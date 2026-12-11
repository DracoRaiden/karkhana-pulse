"""Phase 1 Core AWS CDK Stack for Karkhana Pulse (`ap-southeast-2`).

Provisions 100% scale-to-zero serverless resources matching `contracts/API_CONTRACT.md`:
1. S3 Media Bucket (`karkhana-pulse-media-dev-<account>`) with mobile/PWA browser PUT CORS.
2. 5 On-Demand DynamoDB Tables (`PAY_PER_REQUEST`) with `NEW_AND_OLD_IMAGES` Streams on
   the 4 domain tables (`Orders`, `WorkersAndStock`, `FloorEvents`, `PendingApprovals`)
   and 24h TTL on `WebSocketConnections`.
3. API Gateway WebSocket API (`WSS /live`) + `$connect`/`$disconnect`/`$default` Lambda
   + DynamoDB Stream Broadcaster Lambda (enforcing strict `taskToken` stripping).
4. API Gateway HTTP API (`POST /api/upload-url` + `GET /api/health`) with CORS.
5. AWS Step Functions Standard Workflow (`karkhana-hitl-dev`) using `.waitForTaskToken`
   to persist `taskToken` + `stepFunctionExecutionArn` into `PendingApprovals`.
6. Scoped least-privilege IAM user (`karkhana-partner-b-dev`) for Partner B's local
   `STORAGE_MODE=aws` testing across Bedrock (Nova 2 Lite + Voxtral), S3, DynamoDB, & SFN.
"""

from __future__ import annotations

import json
import zipfile
from pathlib import Path

from aws_cdk import (
    CfnOutput,
    Duration,
    RemovalPolicy,
    Stack,
    aws_amplify as amplify,
    aws_apigatewayv2 as apigwv2,
    aws_apigatewayv2_integrations as apigwv2_integrations,
    aws_dynamodb as dynamodb,
    aws_events as events,
    aws_events_targets as events_targets,
    aws_iam as iam,
    aws_lambda as _lambda,
    aws_lambda_event_sources as lambda_events,
    aws_logs as logs,
    aws_s3 as s3,
    aws_stepfunctions as sfn,
)
from constructs import Construct

INFRA_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = INFRA_DIR.parent
LAMBDAS_DIR = INFRA_DIR / "lambdas"
AWS_AI_DIR = INFRA_DIR / "aws_ai"
LAYERS_DIR = REPO_ROOT / ".tools" / "lambda_layers"


def _build_multimodal_bundle_zip() -> Path:
    """Package `lambdas/multimodal_ai/index.py` + `infra/aws_ai/*.py` onto Drive E:."""
    LAYERS_DIR.mkdir(parents=True, exist_ok=True)
    out_zip = LAYERS_DIR / "multimodal_ai_bundle.zip"
    with zipfile.ZipFile(out_zip, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        entry_file = LAMBDAS_DIR / "multimodal_ai" / "index.py"
        info = zipfile.ZipInfo("index.py", date_time=(2026, 1, 1, 0, 0, 0))
        info.compress_type = zipfile.ZIP_DEFLATED
        zf.writestr(info, entry_file.read_bytes())

        for py_file in sorted(AWS_AI_DIR.glob("*.py")):
            pkg_info = zipfile.ZipInfo(f"aws_ai/{py_file.name}", date_time=(2026, 1, 1, 0, 0, 0))
            pkg_info.compress_type = zipfile.ZIP_DEFLATED
            zf.writestr(pkg_info, py_file.read_bytes())
    return out_zip


def _build_backend_app_bundle_zip() -> Path:
    """Package FastAPI + LangGraph backend (`entrypoint.py`, `agents/`, `contracts/`, `aws_ai/`) on Drive E:."""
    LAYERS_DIR.mkdir(parents=True, exist_ok=True)
    out_zip = LAYERS_DIR / "backend_app_bundle.zip"
    skip_dirs = {"__pycache__", ".pytest_cache", ".local_uploads", "tests", "scripts"}

    def _add_file(zf: zipfile.ZipFile, src: Path, arcname: str) -> None:
        info = zipfile.ZipInfo(arcname, date_time=(2026, 1, 1, 0, 0, 0))
        info.compress_type = zipfile.ZIP_DEFLATED
        zf.writestr(info, src.read_bytes())

    with zipfile.ZipFile(out_zip, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        _add_file(zf, LAMBDAS_DIR / "backend_api" / "entrypoint.py", "entrypoint.py")

        for py_file in sorted(AWS_AI_DIR.glob("*.py")):
            _add_file(zf, py_file, f"aws_ai/{py_file.name}")

        contracts_dir = REPO_ROOT / "contracts"
        for f in sorted(contracts_dir.iterdir()):
            if f.is_file() and f.name in {"__init__.py", "schemas.py", "seed_workshop.json"}:
                _add_file(zf, f, f"contracts/{f.name}")

        agents_dir = REPO_ROOT / "agents"
        for f in sorted(agents_dir.rglob("*")):
            if not f.is_file():
                continue
            rel = f.relative_to(agents_dir)
            if any(part in skip_dirs for part in rel.parts):
                continue
            if f.suffix in {".pyc", ".pyo"} or f.name in {"Dockerfile", "requirements.txt"}:
                continue
            _add_file(zf, f, f"agents/{rel.as_posix()}")

    return out_zip


class KarkhanaCoreStack(Stack):
    """Core serverless data, realtime WebSocket, upload API, and HITL state machine stack."""

    def __init__(self, scope: Construct, construct_id: str, stage_env: str = "dev", **kwargs) -> None:
        super().__init__(scope, construct_id, **kwargs)

        # ---------------------------------------------------------------------
        # 1. S3 Media Bucket (Pre-signed Voice, Defect Photo & Chat Uploads)
        # ---------------------------------------------------------------------
        self.media_bucket = s3.Bucket(
            self,
            "MediaBucket",
            bucket_name=f"karkhana-pulse-media-{stage_env}-{self.account}",
            block_public_access=s3.BlockPublicAccess.BLOCK_ALL,
            encryption=s3.BucketEncryption.S3_MANAGED,
            enforce_ssl=True,
            removal_policy=RemovalPolicy.DESTROY,
            auto_delete_objects=True,
            lifecycle_rules=[
                s3.LifecycleRule(
                    id="ExpireRawUploadsAfter14Days",
                    prefix="uploads/",
                    expiration=Duration.days(14),
                )
            ],
            cors=[
                s3.CorsRule(
                    allowed_methods=[
                        s3.HttpMethods.PUT,
                        s3.HttpMethods.GET,
                        s3.HttpMethods.HEAD,
                        s3.HttpMethods.POST,
                    ],
                    allowed_origins=[
                        "http://localhost:3000",
                        "http://127.0.0.1:3000",
                        "https://*.amplifyapp.com",
                    ],
                    allowed_headers=["*"],
                    exposed_headers=["ETag"],
                    max_age=3000,
                )
            ],
        )

        # ---------------------------------------------------------------------
        # 2. Five Scale-to-Zero DynamoDB Tables (+ NEW_AND_OLD_IMAGES Streams)
        # ---------------------------------------------------------------------
        self.orders_table = dynamodb.Table(
            self,
            "OrdersTable",
            table_name=f"KarkhanaOrders-{stage_env}",
            partition_key=dynamodb.Attribute(name="orderCode", type=dynamodb.AttributeType.STRING),
            billing_mode=dynamodb.BillingMode.PAY_PER_REQUEST,
            stream=dynamodb.StreamViewType.NEW_AND_OLD_IMAGES,
            removal_policy=RemovalPolicy.DESTROY,
        )

        self.workers_stock_table = dynamodb.Table(
            self,
            "WorkersAndStockTable",
            table_name=f"KarkhanaWorkersAndStock-{stage_env}",
            partition_key=dynamodb.Attribute(name="entityType", type=dynamodb.AttributeType.STRING),
            sort_key=dynamodb.Attribute(name="entityId", type=dynamodb.AttributeType.STRING),
            billing_mode=dynamodb.BillingMode.PAY_PER_REQUEST,
            stream=dynamodb.StreamViewType.NEW_AND_OLD_IMAGES,
            removal_policy=RemovalPolicy.DESTROY,
        )

        self.floor_events_table = dynamodb.Table(
            self,
            "FloorEventsTable",
            table_name=f"KarkhanaFloorEvents-{stage_env}",
            partition_key=dynamodb.Attribute(name="workshopId", type=dynamodb.AttributeType.STRING),
            sort_key=dynamodb.Attribute(name="createdAt#eventId", type=dynamodb.AttributeType.STRING),
            billing_mode=dynamodb.BillingMode.PAY_PER_REQUEST,
            stream=dynamodb.StreamViewType.NEW_AND_OLD_IMAGES,
            removal_policy=RemovalPolicy.DESTROY,
        )

        self.approvals_table = dynamodb.Table(
            self,
            "PendingApprovalsTable",
            table_name=f"KarkhanaPendingApprovals-{stage_env}",
            partition_key=dynamodb.Attribute(name="approvalId", type=dynamodb.AttributeType.STRING),
            billing_mode=dynamodb.BillingMode.PAY_PER_REQUEST,
            stream=dynamodb.StreamViewType.NEW_AND_OLD_IMAGES,
            removal_policy=RemovalPolicy.DESTROY,
        )

        self.ws_connections_table = dynamodb.Table(
            self,
            "WsConnectionsTable",
            table_name=f"KarkhanaWsConnections-{stage_env}",
            partition_key=dynamodb.Attribute(name="connectionId", type=dynamodb.AttributeType.STRING),
            billing_mode=dynamodb.BillingMode.PAY_PER_REQUEST,
            time_to_live_attribute="expiresAt",
            removal_policy=RemovalPolicy.DESTROY,
        )

        # ---------------------------------------------------------------------
        # 3. API Gateway WebSocket API (`WSS /live`) + Connection & Stream Lambdas
        # ---------------------------------------------------------------------
        self.ws_handler_fn = _lambda.Function(
            self,
            "WsConnectionHandlerFn",
            function_name=f"karkhana-ws-handler-{stage_env}",
            runtime=_lambda.Runtime.PYTHON_3_12,
            handler="index.handler",
            code=_lambda.Code.from_asset(str(LAMBDAS_DIR / "ws_handler")),
            memory_size=256,
            timeout=Duration.seconds(10),
            log_retention=logs.RetentionDays.ONE_WEEK,
            environment={
                "DDB_WS_CONNECTIONS_TABLE": self.ws_connections_table.table_name,
            },
        )
        self.ws_connections_table.grant_read_write_data(self.ws_handler_fn)

        self.ws_api = apigwv2.WebSocketApi(
            self,
            "LiveWebSocketApi",
            api_name=f"karkhana-pulse-ws-{stage_env}",
            connect_route_options=apigwv2.WebSocketRouteOptions(
                integration=apigwv2_integrations.WebSocketLambdaIntegration(
                    "WsConnectIntegration", self.ws_handler_fn
                )
            ),
            disconnect_route_options=apigwv2.WebSocketRouteOptions(
                integration=apigwv2_integrations.WebSocketLambdaIntegration(
                    "WsDisconnectIntegration", self.ws_handler_fn
                )
            ),
            default_route_options=apigwv2.WebSocketRouteOptions(
                integration=apigwv2_integrations.WebSocketLambdaIntegration(
                    "WsDefaultIntegration", self.ws_handler_fn
                )
            ),
        )

        # Stage named "live" yields wss://<api-id>.execute-api.ap-southeast-2.amazonaws.com/live
        self.ws_stage = apigwv2.WebSocketStage(
            self,
            "LiveWebSocketStage",
            web_socket_api=self.ws_api,
            stage_name="live",
            auto_deploy=True,
        )
        self.ws_api.grant_manage_connections(self.ws_handler_fn)

        self.stream_broadcaster_fn = _lambda.Function(
            self,
            "StreamBroadcasterFn",
            function_name=f"karkhana-stream-broadcaster-{stage_env}",
            runtime=_lambda.Runtime.PYTHON_3_12,
            handler="index.handler",
            code=_lambda.Code.from_asset(str(LAMBDAS_DIR / "stream_broadcaster")),
            memory_size=256,
            timeout=Duration.seconds(20),
            log_retention=logs.RetentionDays.ONE_WEEK,
            environment={
                "DDB_WS_CONNECTIONS_TABLE": self.ws_connections_table.table_name,
                "DDB_ORDERS_TABLE": self.orders_table.table_name,
                "DDB_WORKERS_STOCK_TABLE": self.workers_stock_table.table_name,
                "DDB_FLOOR_EVENTS_TABLE": self.floor_events_table.table_name,
                "DDB_APPROVALS_TABLE": self.approvals_table.table_name,
                "WS_CALLBACK_URL": self.ws_stage.callback_url,
            },
        )
        self.ws_connections_table.grant_read_write_data(self.stream_broadcaster_fn)
        self.ws_api.grant_manage_connections(self.stream_broadcaster_fn)

        for domain_table in (
            self.orders_table,
            self.workers_stock_table,
            self.floor_events_table,
            self.approvals_table,
        ):
            self.stream_broadcaster_fn.add_event_source(
                lambda_events.DynamoEventSource(
                    domain_table,
                    starting_position=_lambda.StartingPosition.LATEST,
                    batch_size=25,
                    retry_attempts=2,
                )
            )

        # ---------------------------------------------------------------------
        # 4. API Gateway HTTP API (`POST /api/upload-url` & `GET /api/health`)
        # ---------------------------------------------------------------------
        self.upload_url_fn = _lambda.Function(
            self,
            "UploadUrlHandlerFn",
            function_name=f"karkhana-upload-url-{stage_env}",
            runtime=_lambda.Runtime.PYTHON_3_12,
            handler="index.handler",
            code=_lambda.Code.from_asset(str(LAMBDAS_DIR / "upload_url")),
            memory_size=256,
            timeout=Duration.seconds(10),
            log_retention=logs.RetentionDays.ONE_WEEK,
            environment={
                "S3_MEDIA_BUCKET": self.media_bucket.bucket_name,
            },
        )
        self.media_bucket.grant_put(self.upload_url_fn)
        self.media_bucket.grant_read(self.upload_url_fn)

        self.http_api = apigwv2.HttpApi(
            self,
            "KarkhanaHttpApi",
            api_name=f"karkhana-pulse-http-{stage_env}",
            cors_preflight=apigwv2.CorsPreflightOptions(
                allow_origins=["*"],
                allow_methods=[
                    apigwv2.CorsHttpMethod.GET,
                    apigwv2.CorsHttpMethod.POST,
                    apigwv2.CorsHttpMethod.PUT,
                    apigwv2.CorsHttpMethod.OPTIONS,
                ],
                allow_headers=["*"],
                max_age=Duration.hours(1),
            ),
        )

        upload_integration = apigwv2_integrations.HttpLambdaIntegration(
            "UploadUrlIntegration", self.upload_url_fn
        )
        self.http_api.add_routes(
            path="/api/upload-url",
            methods=[apigwv2.HttpMethod.POST],
            integration=upload_integration,
        )
        self.http_api.add_routes(
            path="/api/health",
            methods=[apigwv2.HttpMethod.GET],
            integration=upload_integration,
        )

        # ---------------------------------------------------------------------
        # 4B. Phase 2: Multimodal AI Lambda + Linux ffmpeg Layer (`/api/ai/*`)
        # ---------------------------------------------------------------------
        ffmpeg_layer_zip = LAYERS_DIR / "ffmpeg_linux_x64.zip"
        if not ffmpeg_layer_zip.exists():
            from scripts.build_ffmpeg_layer import build_ffmpeg_layer_zip

            ffmpeg_layer_zip = build_ffmpeg_layer_zip()

        self.ffmpeg_layer = _lambda.LayerVersion(
            self,
            "StaticFfmpegLayer",
            layer_version_name=f"karkhana-ffmpeg-{stage_env}",
            code=_lambda.Code.from_asset(str(ffmpeg_layer_zip)),
            compatible_runtimes=[_lambda.Runtime.PYTHON_3_12],
            compatible_architectures=[_lambda.Architecture.X86_64],
            description="Static Linux x86_64 ffmpeg (imageio-ffmpeg) for .webm -> 16kHz .wav transcoding",
        )

        multimodal_bundle = _build_multimodal_bundle_zip()
        self.multimodal_ai_fn = _lambda.Function(
            self,
            "MultimodalAiHandlerFn",
            function_name=f"karkhana-multimodal-ai-{stage_env}",
            runtime=_lambda.Runtime.PYTHON_3_12,
            architecture=_lambda.Architecture.X86_64,
            handler="index.handler",
            code=_lambda.Code.from_asset(str(multimodal_bundle)),
            layers=[self.ffmpeg_layer],
            memory_size=1024,
            timeout=Duration.seconds(30),
            log_retention=logs.RetentionDays.ONE_WEEK,
            environment={
                "S3_MEDIA_BUCKET": self.media_bucket.bucket_name,
                "BEDROCK_MODEL_ID": "global.amazon.nova-2-lite-v1:0",
                "BEDROCK_STT_MODEL_ID": "mistral.voxtral-small-24b-2507",
                "TRANSCRIBE_LANGUAGE_CODE": "ur-PK",
            },
        )
        self.media_bucket.grant_read(self.multimodal_ai_fn)
        self.multimodal_ai_fn.add_to_role_policy(
            iam.PolicyStatement(
                sid="AllowBedrockNovaAndVoxtralConverse",
                actions=[
                    "bedrock:InvokeModel",
                    "bedrock:InvokeModelWithResponseStream",
                ],
                resources=[
                    "arn:aws:bedrock:*::foundation-model/amazon.nova-*",
                    "arn:aws:bedrock:*::foundation-model/mistral.voxtral-*",
                    "arn:aws:bedrock:*::foundation-model/mistral.mistral-large-*",
                    "arn:aws:bedrock:*::foundation-model/qwen.qwen3-*",
                    "arn:aws:bedrock:*::foundation-model/deepseek.*",
                    f"arn:aws:bedrock:*:{self.account}:inference-profile/*amazon.nova-*",
                ],
            )
        )

        multimodal_integration = apigwv2_integrations.HttpLambdaIntegration(
            "MultimodalAiIntegration", self.multimodal_ai_fn
        )
        for ai_route in (
            "/api/ai/transcribe",
            "/api/ai/inspect-defect",
            "/api/ai/parse-floor-event",
            "/api/ai/extract-bootstrap",
        ):
            self.http_api.add_routes(
                path=ai_route,
                methods=[apigwv2.HttpMethod.POST],
                integration=multimodal_integration,
            )

        # ---------------------------------------------------------------------
        # 5. AWS Step Functions Standard Workflow (`waitForTaskToken` HITL)
        # ---------------------------------------------------------------------
        self.hitl_register_token_fn = _lambda.Function(
            self,
            "HitlRegisterTokenFn",
            function_name=f"karkhana-hitl-register-token-{stage_env}",
            runtime=_lambda.Runtime.PYTHON_3_12,
            handler="index.handler",
            code=_lambda.Code.from_asset(str(LAMBDAS_DIR / "hitl_register_token")),
            memory_size=512,
            timeout=Duration.seconds(15),
            log_retention=logs.RetentionDays.ONE_WEEK,
            environment={
                "DDB_APPROVALS_TABLE": self.approvals_table.table_name,
            },
        )
        self.approvals_table.grant_read_write_data(self.hitl_register_token_fn)

        self.hitl_audit_commit_fn = _lambda.Function(
            self,
            "HitlAuditCommitFn",
            function_name=f"karkhana-hitl-audit-commit-{stage_env}",
            runtime=_lambda.Runtime.PYTHON_3_12,
            handler="index.handler",
            code=_lambda.Code.from_asset(str(LAMBDAS_DIR / "hitl_audit_commit")),
            memory_size=512,
            timeout=Duration.seconds(60),
            log_retention=logs.RetentionDays.ONE_WEEK,
            environment={
                "DDB_APPROVALS_TABLE": self.approvals_table.table_name,
                "S3_MEDIA_BUCKET": self.media_bucket.bucket_name,
            },
        )
        self.approvals_table.grant_read_write_data(self.hitl_audit_commit_fn)
        self.hitl_audit_commit_fn.add_to_role_policy(
            iam.PolicyStatement(
                sid="WriteImmutableHitlAuditReceipts",
                actions=["s3:PutObject"],
                resources=[f"{self.media_bucket.bucket_arn}/audit/*"],
            )
        )

        # Tamper-resistance: deny `s3:PutObject` under `audit/*` to every principal
        # except `HitlAuditCommitFn`'s execution role (`s3:DeleteObject` remains allowed
        # for stack cleanup / test teardown).
        self.media_bucket.add_to_resource_policy(
            iam.PolicyStatement(
                sid="DenyAuditWritesExceptHitlCommitRole",
                effect=iam.Effect.DENY,
                principals=[iam.AnyPrincipal()],
                actions=["s3:PutObject"],
                resources=[f"{self.media_bucket.bucket_arn}/audit/*"],
                conditions={
                    "ArnNotEquals": {
                        "aws:PrincipalArn": self.hitl_audit_commit_fn.role.role_arn,
                    }
                },
            )
        )

        hitl_asl = {
            "Comment": (
                "Karkhana Pulse Phase 3 Standard HITL Workflow "
                "(T+0 Lambda .waitForTaskToken + Dual Reject/Timeout Catch + Immutable S3 Audit)"
            ),
            "StartAt": "WaitForOwnerApproval",
            "States": {
                "WaitForOwnerApproval": {
                    "Type": "Task",
                    "Resource": "arn:aws:states:::lambda:invoke.waitForTaskToken",
                    "Parameters": {
                        "FunctionName": self.hitl_register_token_fn.function_arn,
                        "Payload": {
                            "approval.$": "$",
                            "taskToken.$": "$$.Task.Token",
                            "stepFunctionExecutionArn.$": "$$.Execution.Id",
                        },
                    },
                    "TimeoutSeconds": 86400,
                    "ResultPath": "$.callbackResult",
                    "Next": "TagApprovedOutcome",
                    "Retry": [
                        {
                            "ErrorEquals": [
                                "Lambda.ServiceException",
                                "Lambda.AWSLambdaException",
                                "Lambda.SdkClientException",
                                "Lambda.TooManyRequestsException",
                            ],
                            "IntervalSeconds": 1,
                            "MaxAttempts": 2,
                            "BackoffRate": 2.0,
                        }
                    ],
                    "Catch": [
                        {
                            "ErrorEquals": ["OwnerRejected", "OwnerRejectedApproval"],
                            "ResultPath": "$.rejectionError",
                            "Next": "TagRejectedOutcome",
                        },
                        {
                            "ErrorEquals": ["States.Timeout"],
                            "ResultPath": "$.timeoutError",
                            "Next": "TagExpiredOutcome",
                        },
                    ],
                },
                "TagApprovedOutcome": {
                    "Type": "Pass",
                    "Parameters": {"outcome.$": "$.callbackResult.status"},
                    "ResultPath": "$.auditMeta",
                    "Next": "CommitAuditAndPurgeToken",
                },
                "TagRejectedOutcome": {
                    "Type": "Pass",
                    "Result": {"outcome": "REJECTED"},
                    "ResultPath": "$.auditMeta",
                    "Next": "CommitAuditAndPurgeToken",
                },
                "TagExpiredOutcome": {
                    "Type": "Pass",
                    "Result": {"outcome": "EXPIRED_AUTO_REJECTED"},
                    "ResultPath": "$.auditMeta",
                    "Next": "CommitAuditAndPurgeToken",
                },
                "CommitAuditAndPurgeToken": {
                    "Type": "Task",
                    "Resource": "arn:aws:states:::lambda:invoke",
                    "Parameters": {
                        "FunctionName": self.hitl_audit_commit_fn.function_arn,
                        "Payload": {
                            "outcome.$": "$.auditMeta.outcome",
                            "executionArn.$": "$$.Execution.Id",
                            "executionName.$": "$$.Execution.Name",
                            "state.$": "$",
                        },
                    },
                    "ResultPath": "$.auditCommit",
                    "Retry": [
                        {
                            "ErrorEquals": ["States.ALL"],
                            "IntervalSeconds": 1,
                            "MaxAttempts": 2,
                            "BackoffRate": 2.0,
                        }
                    ],
                    "Next": "ApprovalWorkflowComplete",
                },
                "ApprovalWorkflowComplete": {
                    "Type": "Succeed",
                },
            },
        }

        self.hitl_state_machine = sfn.StateMachine(
            self,
            "HitlApprovalStateMachine",
            state_machine_name=f"karkhana-hitl-{stage_env}",
            state_machine_type=sfn.StateMachineType.STANDARD,
            definition_body=sfn.DefinitionBody.from_string(json.dumps(hitl_asl)),
            timeout=Duration.hours(24),
        )
        self.hitl_register_token_fn.grant_invoke(self.hitl_state_machine)
        self.hitl_audit_commit_fn.grant_invoke(self.hitl_state_machine)
        self.approvals_table.grant_read_write_data(self.hitl_state_machine)

        # ---------------------------------------------------------------------
        # 5B. Phase 4: Full FastAPI + LangGraph Backend API Lambda (`Mangum`)
        # ---------------------------------------------------------------------
        backend_deps_zip = LAYERS_DIR / "backend_deps_linux_x64.zip"
        if not backend_deps_zip.exists():
            from scripts.build_backend_layer import build_backend_deps_layer

            backend_deps_zip = build_backend_deps_layer()

        self.backend_deps_layer = _lambda.LayerVersion(
            self,
            "BackendDepsLayer",
            layer_version_name=f"karkhana-backend-deps-{stage_env}",
            code=_lambda.Code.from_asset(str(backend_deps_zip)),
            compatible_runtimes=[_lambda.Runtime.PYTHON_3_12],
            compatible_architectures=[_lambda.Architecture.X86_64],
            description="Linux x86_64 cp312 FastAPI, Pydantic v2, LangGraph 1.x & Mangum layer",
        )

        backend_app_zip = _build_backend_app_bundle_zip()
        self.backend_api_fn = _lambda.Function(
            self,
            "BackendApiHandlerFn",
            function_name=f"karkhana-backend-api-{stage_env}",
            runtime=_lambda.Runtime.PYTHON_3_12,
            architecture=_lambda.Architecture.X86_64,
            handler="entrypoint.handler",
            code=_lambda.Code.from_asset(str(backend_app_zip)),
            layers=[self.backend_deps_layer, self.ffmpeg_layer],
            memory_size=1536,
            timeout=Duration.seconds(30),
            log_retention=logs.RetentionDays.ONE_WEEK,
            environment={
                "STORAGE_MODE": "aws",
                "LLM_MODE": "bedrock",
                "STT_MODE": "bedrock_audio",
                "BEDROCK_MODEL_ID": "global.amazon.nova-2-lite-v1:0",
                "BEDROCK_COPILOT_MODEL_ID": "mistral.mistral-large-3-675b-instruct",
                "BEDROCK_AUDIO_MODEL_ID": "mistral.voxtral-small-24b-2507",
                "BEDROCK_STT_MODEL_ID": "mistral.voxtral-small-24b-2507",
                "BEDROCK_TIMEOUT_SECONDS": "24",
                "BEDROCK_FALLBACK_ON_ERROR": "true",
                "TRANSCRIBE_LANGUAGE_CODE": "ur-PK",
                "LOCAL_UPLOAD_DIR": "/tmp/local_uploads",
                "CORS_ORIGINS": "*",
                "S3_MEDIA_BUCKET": self.media_bucket.bucket_name,
                "DDB_ORDERS_TABLE": self.orders_table.table_name,
                "DDB_WORKERS_STOCK_TABLE": self.workers_stock_table.table_name,
                "DDB_FLOOR_EVENTS_TABLE": self.floor_events_table.table_name,
                "DDB_APPROVALS_TABLE": self.approvals_table.table_name,
                "DDB_WS_CONNECTIONS_TABLE": self.ws_connections_table.table_name,
                "STEP_FUNCTIONS_HITL_ARN": self.hitl_state_machine.state_machine_arn,
                "REKOGNITION_COLLECTION_ID": f"karkhana-workers-{stage_env}",
            },
        )

        self.media_bucket.grant_read_write(self.backend_api_fn)
        for tbl in (
            self.orders_table,
            self.workers_stock_table,
            self.floor_events_table,
            self.approvals_table,
            self.ws_connections_table,
        ):
            tbl.grant_read_write_data(self.backend_api_fn)

        self.backend_api_fn.add_to_role_policy(
            iam.PolicyStatement(
                sid="BackendStepFunctionsHitl",
                actions=[
                    "states:StartExecution",
                    "states:SendTaskSuccess",
                    "states:SendTaskFailure",
                    "states:DescribeExecution",
                    "states:DescribeStateMachine",
                ],
                resources=[
                    self.hitl_state_machine.state_machine_arn,
                    f"arn:aws:states:{self.region}:{self.account}:execution:karkhana-hitl-{stage_env}:*",
                ],
            )
        )
        self.backend_api_fn.add_to_role_policy(
            iam.PolicyStatement(
                sid="BackendBedrockNovaAndVoxtral",
                actions=[
                    "bedrock:InvokeModel",
                    "bedrock:InvokeModelWithResponseStream",
                ],
                resources=[
                    "arn:aws:bedrock:*::foundation-model/amazon.nova-*",
                    "arn:aws:bedrock:*::foundation-model/mistral.voxtral-*",
                    "arn:aws:bedrock:*::foundation-model/mistral.mistral-large-*",
                    "arn:aws:bedrock:*::foundation-model/qwen.qwen3-*",
                    "arn:aws:bedrock:*::foundation-model/deepseek.*",
                    f"arn:aws:bedrock:*:{self.account}:inference-profile/*amazon.nova-*",
                ],
            )
        )
        self.backend_api_fn.add_to_role_policy(
            iam.PolicyStatement(
                sid="BackendRekognitionAttendance",
                actions=[
                    "rekognition:CreateCollection",
                    "rekognition:DescribeCollection",
                    "rekognition:IndexFaces",
                    "rekognition:SearchFacesByImage",
                    "rekognition:DeleteFaces",
                    "rekognition:DetectFaces",
                ],
                resources=["*"],
            )
        )

        backend_integration = apigwv2_integrations.HttpLambdaIntegration(
            "BackendApiIntegration", self.backend_api_fn
        )
        backend_routes: list[tuple[str, list[apigwv2.HttpMethod]]] = [
            ("/health", [apigwv2.HttpMethod.GET]),
            ("/api/state", [apigwv2.HttpMethod.GET]),
            ("/api/bootstrap", [apigwv2.HttpMethod.POST]),
            ("/api/floor-event", [apigwv2.HttpMethod.POST]),
            ("/api/approvals/{approval_id}/decision", [apigwv2.HttpMethod.POST]),
            ("/api/reset-demo", [apigwv2.HttpMethod.POST]),
            ("/api/supplier-bill", [apigwv2.HttpMethod.POST]),
            ("/api/attendance/enroll", [apigwv2.HttpMethod.POST]),
            ("/api/attendance/clock", [apigwv2.HttpMethod.POST]),
            ("/api/payroll/advance", [apigwv2.HttpMethod.POST]),
            ("/api/daily-chat/parse", [apigwv2.HttpMethod.POST]),
            ("/api/daily-chat/commit", [apigwv2.HttpMethod.POST]),
        ]
        for route_path, route_methods in backend_routes:
            self.http_api.add_routes(
                path=route_path,
                methods=route_methods,
                integration=backend_integration,
            )

        # ---------------------------------------------------------------------
        # 5C. Phase 5: EventBridge 5-Minute Demo Warm-Up Rule + AWS Amplify PWA
        # ---------------------------------------------------------------------
        http_base_url = (self.http_api.url or "").rstrip("/")

        self.demo_warmup_rule = events.Rule(
            self,
            "DemoWarmupRule",
            rule_name=f"karkhana-demo-warmup-{stage_env}",
            description="Keeps BackendApiFn and HitlRegisterTokenFn warm every 5 minutes for zero stage cold starts",
            schedule=events.Schedule.rate(Duration.minutes(5)),
            enabled=True,
        )
        self.demo_warmup_rule.add_target(
            events_targets.LambdaFunction(
                self.backend_api_fn,
                event=events.RuleTargetInput.from_object(
                    {
                        "version": "2.0",
                        "routeKey": "GET /health",
                        "rawPath": "/health",
                        "rawQueryString": "",
                        "headers": {"host": "warmup.internal"},
                        "requestContext": {
                            "http": {
                                "method": "GET",
                                "path": "/health",
                                "protocol": "HTTP/1.1",
                                "sourceIp": "127.0.0.1",
                                "userAgent": "EventBridgeWarmup",
                            }
                        },
                        "isBase64Encoded": False,
                    }
                ),
            )
        )
        self.demo_warmup_rule.add_target(
            events_targets.LambdaFunction(
                self.hitl_register_token_fn,
                event=events.RuleTargetInput.from_object({"warmup": True}),
            )
        )

        self.amplify_app = amplify.CfnApp(
            self,
            "KarkhanaAmplifyPwaApp",
            name=f"karkhana-pulse-pwa-{stage_env}",
            platform="WEB",
            environment_variables=[
                amplify.CfnApp.EnvironmentVariableProperty(
                    name="NEXT_PUBLIC_API_URL",
                    value=http_base_url,
                ),
                amplify.CfnApp.EnvironmentVariableProperty(
                    name="NEXT_PUBLIC_WS_URL",
                    value=self.ws_stage.url,
                ),
            ],
            custom_rules=[
                amplify.CfnApp.CustomRuleProperty(
                    source="/floor",
                    target="/floor/index.html",
                    status="200",
                ),
                amplify.CfnApp.CustomRuleProperty(
                    source="/owner",
                    target="/owner/index.html",
                    status="200",
                ),
            ],
        )

        self.amplify_main_branch = amplify.CfnBranch(
            self,
            "KarkhanaAmplifyMainBranch",
            app_id=self.amplify_app.attr_app_id,
            branch_name="main",
            stage="PRODUCTION",
            enable_auto_build=False,
        )

        # ---------------------------------------------------------------------
        # 6. Scoped Least-Privilege IAM Dev User for Partner B (`STORAGE_MODE=aws`)
        # ---------------------------------------------------------------------
        self.partner_b_user = iam.User(
            self,
            "PartnerBDevUser",
            user_name=f"karkhana-partner-b-{stage_env}",
        )

        partner_b_policy = iam.ManagedPolicy(
            self,
            "PartnerBScopedManagedPolicy",
            managed_policy_name=f"KarkhanaPartnerBScopedAccess-{stage_env}",
            statements=[
                iam.PolicyStatement(
                    sid="ScopedS3Media",
                    actions=[
                        "s3:GetObject",
                        "s3:PutObject",
                        "s3:DeleteObject",
                        "s3:ListBucket",
                    ],
                    resources=[
                        self.media_bucket.bucket_arn,
                        f"{self.media_bucket.bucket_arn}/*",
                    ],
                ),
                iam.PolicyStatement(
                    sid="ScopedDynamoDB",
                    actions=[
                        "dynamodb:GetItem",
                        "dynamodb:PutItem",
                        "dynamodb:UpdateItem",
                        "dynamodb:DeleteItem",
                        "dynamodb:Query",
                        "dynamodb:Scan",
                        "dynamodb:BatchGetItem",
                        "dynamodb:BatchWriteItem",
                        "dynamodb:DescribeTable",
                    ],
                    resources=[
                        f"arn:aws:dynamodb:{self.region}:{self.account}:table/Karkhana*-{stage_env}"
                    ],
                ),
                iam.PolicyStatement(
                    sid="ScopedStepFunctions",
                    actions=[
                        "states:StartExecution",
                        "states:SendTaskSuccess",
                        "states:SendTaskFailure",
                        "states:DescribeStateMachine",
                        "states:DescribeExecution",
                        "states:GetExecutionHistory",
                        "states:StopExecution",
                    ],
                    resources=[
                        self.hitl_state_machine.state_machine_arn,
                        f"arn:aws:states:{self.region}:{self.account}:execution:karkhana-hitl-{stage_env}:*",
                    ],
                ),
                iam.PolicyStatement(
                    sid="ScopedBedrock",
                    actions=[
                        "bedrock:InvokeModel",
                        "bedrock:InvokeModelWithResponseStream",
                    ],
                    resources=[
                        "arn:aws:bedrock:*::foundation-model/amazon.nova-*",
                        "arn:aws:bedrock:*::foundation-model/mistral.voxtral-*",
                        f"arn:aws:bedrock:*:{self.account}:inference-profile/*amazon.nova-*",
                    ],
                ),
                iam.PolicyStatement(
                    sid="ScopedWsAndAiLambda",
                    actions=[
                        "execute-api:ManageConnections",
                        "lambda:InvokeFunction",
                    ],
                    resources=[
                        f"arn:aws:execute-api:{self.region}:{self.account}:{self.ws_api.api_id}/live/POST/@connections/*",
                        self.multimodal_ai_fn.function_arn,
                    ],
                ),
            ],
        )
        self.partner_b_user.add_managed_policy(partner_b_policy)

        # ---------------------------------------------------------------------
        # 7. CloudFormation Outputs (1-to-1 Mapping to `.env.example`)
        # ---------------------------------------------------------------------
        CfnOutput(self, "AwsRegion", value=self.region)
        CfnOutput(self, "BedrockModelId", value="global.amazon.nova-2-lite-v1:0")
        CfnOutput(self, "BedrockSttModelId", value="mistral.voxtral-small-24b-2507")
        CfnOutput(self, "S3MediaBucket", value=self.media_bucket.bucket_name)
        CfnOutput(self, "DdbOrdersTable", value=self.orders_table.table_name)
        CfnOutput(self, "DdbWorkersStockTable", value=self.workers_stock_table.table_name)
        CfnOutput(self, "DdbFloorEventsTable", value=self.floor_events_table.table_name)
        CfnOutput(self, "DdbApprovalsTable", value=self.approvals_table.table_name)
        CfnOutput(self, "DdbWsConnectionsTable", value=self.ws_connections_table.table_name)
        CfnOutput(self, "StepFunctionsHitlArn", value=self.hitl_state_machine.state_machine_arn)
        CfnOutput(self, "NextPublicApiUrl", value=http_base_url)
        CfnOutput(self, "NextPublicWsUrl", value=self.ws_stage.url)
        CfnOutput(self, "PartnerBIamUserName", value=self.partner_b_user.user_name)
        CfnOutput(self, "MultimodalAiFunctionName", value=self.multimodal_ai_fn.function_name)
        CfnOutput(self, "BackendApiFunctionName", value=self.backend_api_fn.function_name)
        CfnOutput(self, "WarmupRuleName", value=self.demo_warmup_rule.rule_name)
        CfnOutput(self, "AmplifyAppId", value=self.amplify_app.attr_app_id)
        CfnOutput(self, "AmplifyBranchName", value=self.amplify_main_branch.branch_name)
        CfnOutput(
            self,
            "PublicFrontendUrl",
            value=f"https://main.{self.amplify_app.attr_default_domain}",
        )
