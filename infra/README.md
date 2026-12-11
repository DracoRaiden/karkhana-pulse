# AWS Infrastructure (`/infra`) — Partner A Ownership

This directory owns the **AWS CDK (Python)** serverless cloud stack for **Karkhana Pulse** (**AWSome Build Hackathon 1.0**):

- **Target AWS Region:** `ap-southeast-2` (Sydney — locked per AWS Organization SCP `p-9o3tvxdp`)
- **IaC:** AWS CDK v2 in Python (`infra/app.py`, `infra/stacks/karkhana_core_stack.py`)
- **Storage & State:** Amazon S3 (`karkhana-pulse-media-dev-<account>`, pre-signed `PUT` + browser CORS) + 5 On-Demand DynamoDB tables (`NEW_AND_OLD_IMAGES` Streams enabled on the 4 domain tables)
- **API & Realtime:** Amazon API Gateway HTTP API (`POST /api/upload-url`, `GET /api/health`) + WebSocket API (`WSS /live`) + DynamoDB Stream Broadcaster Lambda (strictly strips `taskToken`)
- **HITL Orchestration:** AWS Step Functions Standard Workflow (`karkhana-hitl-dev`, `.waitForTaskToken`)
- **AI Models (Amazon Bedrock):**
  - Text, Reasoning & Multimodal Vision: `global.amazon.nova-2-lite-v1:0`
  - Synchronous Multilingual Speech-to-Text (`<1.5s`): `mistral.voxtral-small-24b-2507` via Bedrock `converse` API (replaces SCP-restricted Amazon Transcribe Batch)
- **Partner B Dev Access:** Scoped least-privilege IAM user `karkhana-partner-b-dev`

## Drive E: Environment Rule (Zero Writes to Drive C:)

Always activate the E-drive toolchain wrapper first in any new PowerShell session:

```powershell
. .\infra\scripts\use_e_drive.ps1
```

## Deploy & Verification Commands

```powershell
# Phase 0: Verify STS, Nova 2 Lite (Text + Vision), and Bedrock Voxtral Speech
python infra\scripts\phase0_smoke_test.py

# Phase 1: Synthesize, bootstrap (first time only), and deploy Core Stack
Push-Location infra
cdk synth
cdk bootstrap aws://589269987623/ap-southeast-2
cdk deploy KarkhanaPulseCore-dev --require-approval never
Pop-Location

# Phase 1 Live End-to-End Verification (S3 CORS PUT + Live WebSocket + Step Functions HITL)
python infra\scripts\phase1_verify.py

# Phase 2 Live Multimodal AI Verification (.webm Opus STT + Defect Vision + WhatsApp/Parchi Bootstrap)
python infra\scripts\phase2_verify.py

# Phase 3 Live HITL, WebSocket Dedup, Token Purge & S3 Tamper-Proof Audit Verification
python infra\scripts\phase3_verify.py

# Phase 4 Public Deployed Backend API Verification (all 7 locked endpoints live on AWS)
python infra\scripts\phase4_verify.py

# Phase 5 Build & Publish Next.js PWA to AWS Amplify Hosting + Final Stage-Ready Verification
python infra\scripts\deploy_amplify.py
python infra\scripts\phase5_verify.py
```

## Live Public Production URLs (`ap-southeast-2`)

- **Public PWA Home:** `https://main.d1mkn842h6a8wz.amplifyapp.com/`
- **Demo Role Chooser:** `https://main.d1mkn842h6a8wz.amplifyapp.com/demo/`
- **Floor Master PWA:** `https://main.d1mkn842h6a8wz.amplifyapp.com/floor/`
- **Owner Control Tower:** `https://main.d1mkn842h6a8wz.amplifyapp.com/owner/`
- **Public HTTPS API:** `https://hg227zbjs9.execute-api.ap-southeast-2.amazonaws.com`
- **Public Live WebSocket:** `wss://501cc5xl4a.execute-api.ap-southeast-2.amazonaws.com/live`

### Post-Hackathon Cost Control (Optional)
```powershell
# Disable the 5-minute warm-up rule after judging concludes
aws events disable-rule --name karkhana-demo-warmup-dev --region ap-southeast-2
```

## Phase 2 Multimodal AWS AI Endpoints & Python SDK (`infra/aws_ai/`)

Deployed on `karkhana-multimodal-ai-dev` (with `karkhana-ffmpeg-dev` static Linux `x86_64` `ffmpeg` layer for automatic `.webm` Opus → `16 kHz .wav` transcoding):

- `POST /api/ai/transcribe` → `{ "audioS3Key": "uploads/audio/..." }` (accepts `.webm`, `.ogg`, `.m4a`, `.wav`, `.mp3`)
- `POST /api/ai/inspect-defect` → `{ "imageS3Key": "uploads/image/...", "contextText": "..." }` → `DefectAssessment`
- `POST /api/ai/parse-floor-event` → `FloorEventRequest` → `FloorEventParsed`
- `POST /api/ai/extract-bootstrap` → `{ "chatText": "..." }` or `{ "imageS3Key": "..." }` → `{ "orders", "workers", "stock" }`

Or import directly in Python:
```python
from infra.aws_ai import (
    transcribe_s3_audio,
    inspect_s3_defect_image,
    parse_multimodal_floor_event,
    extract_workshop_bootstrap,
)
```

## Contract Reference

All HTTP/WebSocket endpoints, `camelCase` JSON payloads, DynamoDB table/key schemas, and Step Functions input/callback contracts are locked in [`../contracts/API_CONTRACT.md`](../contracts/API_CONTRACT.md).
