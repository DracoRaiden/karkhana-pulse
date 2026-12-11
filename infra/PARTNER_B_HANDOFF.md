# Karkhana Pulse — Partner A → Partner B Live AWS Handoff (`Phase 1 Deployed`)

All core AWS infrastructure is **deployed and live-verified** in AWS Account `589269987623`. Copy the `.env` block below directly into `.env` (for `/agents`) and `web/.env.local` (for `/web`).

---

## 1. Live `.env` / `web/.env.local` Configuration

```dotenv
STORAGE_MODE=aws
AWS_REGION=ap-southeast-2
BEDROCK_MODEL_ID=global.amazon.nova-2-lite-v1:0
BEDROCK_STT_MODEL_ID=mistral.voxtral-small-24b-2507
TRANSCRIBE_LANGUAGE_CODE=ur-PK
S3_MEDIA_BUCKET=karkhana-pulse-media-dev-589269987623
DDB_ORDERS_TABLE=KarkhanaOrders-dev
DDB_WORKERS_STOCK_TABLE=KarkhanaWorkersAndStock-dev
DDB_FLOOR_EVENTS_TABLE=KarkhanaFloorEvents-dev
DDB_APPROVALS_TABLE=KarkhanaPendingApprovals-dev
DDB_WS_CONNECTIONS_TABLE=KarkhanaWsConnections-dev
STEP_FUNCTIONS_HITL_ARN=arn:aws:states:ap-southeast-2:589269987623:stateMachine:karkhana-hitl-dev
NEXT_PUBLIC_API_URL=https://hg227zbjs9.execute-api.ap-southeast-2.amazonaws.com
NEXT_PUBLIC_WS_URL=wss://501cc5xl4a.execute-api.ap-southeast-2.amazonaws.com/live
```

---

## 2. Point-by-Point Confirmation & Integration Spec (Actual Deployed Architecture)

### 1. Primary `AWS_REGION`
- **Locked Value:** `AWS_REGION=ap-southeast-2` (Sydney).
- **Why & Co-location Confirmation:** Our hackathon AWS Organization enforces Service Control Policy `p-9o3tvxdp`, which permits regional compute/storage/orchestration exclusively in `ap-southeast-2`. **100% of our stack** — Amazon Bedrock runtime calls, Speech-to-Text (via Bedrock), Step Functions, S3, API Gateway (HTTP + WebSocket), and DynamoDB — is **co-located in `ap-southeast-2`**.

### 2. Amazon Bedrock Model Verification
- **Locked Value:** `BEDROCK_MODEL_ID=global.amazon.nova-2-lite-v1:0`
- **Verification Status:** Enabled and verified live in `ap-southeast-2` via `bedrock-runtime.converse(...)`:
  - Roman-Urdu floor message → structured `camelCase` JSON extraction: **~1.71s**
  - Multimodal defect fabric vision (`SCRAP` / `stainDetected` classification): **~1.63s–3.75s**
- *(Note: Do not use `us.amazon.nova-2-lite-v1:0` in `ap-southeast-2` as `us.*` is restricted to US regions; `global.amazon.nova-2-lite-v1:0` is the active cross-region profile in `ap-southeast-2`.)*

### 3. Speech-to-Text (`ur-PK` / Urdu & Roman-Urdu Audio) Check & Architecture
- **Locked Value:** `BEDROCK_STT_MODEL_ID=mistral.voxtral-small-24b-2507` (called synchronously via **Amazon Bedrock `converse` API** in `ap-southeast-2`).
- **Important Change Over Amazon Transcribe:** Organization SCP `p-gnsgud55` explicitly denies `transcribe:*` across the hackathon organization. Instead, we verified **`mistral.voxtral-small-24b-2507`** natively on Amazon Bedrock in `ap-southeast-2`:
  - **No S3 event-driven trigger and no batch polling needed:** It runs **synchronously in `0.77s–0.96s`** inside `POST /api/floor-event` via a single `bedrock_runtime.converse(...)` call (15× faster than Transcribe Batch polling and keeps us well under API Gateway's 30s timeout).
  - **Audio Format Update (Phase 2 Deployed!):** Browser **`audio/webm` (Opus)** uploads now work **out-of-the-box with zero frontend changes**! We deployed `karkhana-multimodal-ai-dev` with a static Linux `x86_64` `ffmpeg` Lambda Layer (`karkhana-ffmpeg-dev`) and `infra/aws_ai/audio_transcriber.py`, which auto-detects `.webm` / `.ogg` / `.m4a`, transcodes to 16 kHz mono `.wav` in `<60ms`, and calls Bedrock `mistral.voxtral-small-24b-2507` in **~1.37s**.
    - Call over HTTP: `POST https://hg227zbjs9.execute-api.ap-southeast-2.amazonaws.com/api/ai/transcribe` with `{"audioS3Key": "..."}` (plus `/api/ai/inspect-defect`, `/api/ai/parse-floor-event`, `/api/ai/extract-bootstrap`), **or** import `from infra.aws_ai import transcribe_s3_audio, inspect_s3_defect_image, parse_multimodal_floor_event, extract_workshop_bootstrap` directly in Python!
    ```python
    resp = bedrock_runtime.converse(
        modelId=os.environ["BEDROCK_STT_MODEL_ID"],  # "mistral.voxtral-small-24b-2507"
        messages=[{
            "role": "user",
            "content": [
                {"audio": {"format": "wav", "source": {"bytes": wav_bytes}}},
                {"text": "Transcribe this Urdu / Roman-Urdu workshop voice note verbatim into Roman Urdu."},
            ],
        }],
        inferenceConfig={"maxTokens": 300, "temperature": 0.0},
    )
    transcript = resp["output"]["message"]["content"][0]["text"].strip()
    ```

### 4. S3 Bucket Name & CORS
- **Locked Value:** `S3_MEDIA_BUCKET=karkhana-pulse-media-dev-589269987623`
- **CORS & Pre-Signed Upload Confirmation:**
  - Browser `PUT`, `GET`, `HEAD`, and `POST` CORS is **enabled and verified live** (`200 OK` preflight + binary upload) for `http://localhost:3000`, `http://127.0.0.1:3000`, and `https://*.amplifyapp.com` (`ExposedHeaders: ["ETag"]`, `AllowedHeaders: ["*"]`).
  - `POST https://hg227zbjs9.execute-api.ap-southeast-2.amazonaws.com/api/upload-url` is already live and returns regional SigV4 virtual-hosted pre-signed `PUT` URLs (`s3.ap-southeast-2.amazonaws.com`, `expiresInSeconds: 300`) matching `UploadUrlRequest` / `UploadUrlResponse`.

### 5. DynamoDB Table Names (Dev Stack) & Streams
All 5 tables are provisioned (`PAY_PER_REQUEST`) in `ap-southeast-2` matching `contracts/API_CONTRACT.md` PK/SK schemas:
- `DDB_ORDERS_TABLE=KarkhanaOrders-dev` (`PK: orderCode` [S]) — **Stream `NEW_AND_OLD_IMAGES` enabled**
- `DDB_WORKERS_STOCK_TABLE=KarkhanaWorkersAndStock-dev` (`PK: entityType` [S], `SK: entityId` [S]) — **Stream `NEW_AND_OLD_IMAGES` enabled**
- `DDB_FLOOR_EVENTS_TABLE=KarkhanaFloorEvents-dev` (`PK: workshopId` [S], `SK: createdAt#eventId` [S]) — **Stream `NEW_AND_OLD_IMAGES` enabled**
- `DDB_APPROVALS_TABLE=KarkhanaPendingApprovals-dev` (`PK: approvalId` [S]) — **Stream `NEW_AND_OLD_IMAGES` enabled**
- `DDB_WS_CONNECTIONS_TABLE=KarkhanaWsConnections-dev` (`PK: connectionId` [S], 24h TTL on `expiresAt`)
- **Live Broadcaster Active:** All 4 domain table streams are already wired to `karkhana-stream-broadcaster-dev`, which automatically fans out `ORDER_UPDATED`, `WAGE_UPDATED`, `STOCK_UPDATED`, `WORKSHOP_RESET`, `FLOOR_EVENT_LOGGED`, `APPROVAL_CREATED`, and `APPROVAL_RESOLVED` frames to connected WebSocket clients while **strictly stripping `taskToken`**.

### 6. Step Functions HITL ARN (`waitForTaskToken`)
- **Locked Value:** `STEP_FUNCTIONS_HITL_ARN=arn:aws:states:ap-southeast-2:589269987623:stateMachine:karkhana-hitl-dev`
- **Workflow Behavior Confirmed Live:**
  - **Type:** AWS Step Functions **Standard** Workflow (`$0.00` idle cost while paused).
  - **Persistence:** Runs a 1-second initial settle wait (so a `StartExecution` followed immediately by your `put_item` won't race), then invokes `karkhana-hitl-register-token-dev` via `arn:aws:states:::lambda:invoke.waitForTaskToken` to atomically `UpdateItem` **`taskToken`** + **`stepFunctionExecutionArn`** into `KarkhanaPendingApprovals-dev` keyed by `approvalId` (preserving all `ApprovalCard` attributes).
  - **Callbacks:** Verified with `states:SendTaskSuccess` (`APPROVE` / `EDIT_APPROVE`) and catches `states:SendTaskFailure` (`error="OwnerRejectedApproval"`), updating `status` / `resolvedAt` and removing the spent `taskToken` from DynamoDB automatically.

### 7. API Gateway & WebSocket Dev URLs
- **HTTP API Base URL:** `NEXT_PUBLIC_API_URL=https://hg227zbjs9.execute-api.ap-southeast-2.amazonaws.com`
  - Live routes right now: `GET /api/health` and `POST /api/upload-url` *(remaining `/agents` routes mount onto this same HTTP API in Phase 4)*.
- **WebSocket Live URL:** `NEXT_PUBLIC_WS_URL=wss://501cc5xl4a.execute-api.ap-southeast-2.amazonaws.com/live`
  - Stage is named `/live` to match `WSS /live` in `API_CONTRACT.md`; `$connect`, `$disconnect`, `$default` (`{"action":"ping"}` → `PONG`), and real-time DynamoDB Stream delta broadcasts are live right now.

### 8. Dev AWS Credentials / Scoped IAM User Strategy
- **Provisioned IAM User:** `karkhana-partner-b-dev` (in account `589269987623`).
- **Least-Privilege Inline Policy (`KarkhanaPartnerBScopedAccess-dev`):**
  - `bedrock:InvokeModel` & `bedrock:InvokeModelWithResponseStream` on `amazon.nova-*` (foundation + inference profiles) and `mistral.voxtral-*`
  - `s3:GetObject`, `s3:PutObject`, `s3:DeleteObject`, `s3:ListBucket` scoped strictly to `karkhana-pulse-media-dev-589269987623`
  - `dynamodb:GetItem`, `PutItem`, `UpdateItem`, `DeleteItem`, `Query`, `Scan`, `BatchGetItem`, `BatchWriteItem`, `DescribeTable` scoped strictly to the 5 `Karkhana*-dev` tables
  - `states:StartExecution`, `SendTaskSuccess`, `SendTaskFailure`, `DescribeStateMachine`, `DescribeExecution`, `GetExecutionHistory`, `StopExecution` scoped strictly to `karkhana-hitl-dev`
  - `execute-api:ManageConnections` scoped to `karkhana-pulse-ws-dev` (`/live`)
  - *(Note: `transcribe:*` is omitted intentionally because Amazon Transcribe is blocked by Organization SCP `p-gnsgud55`; speech runs through `bedrock:InvokeModel` on `mistral.voxtral-small-24b-2507`.)*
