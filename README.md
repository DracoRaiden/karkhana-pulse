# Karkhana Pulse

> **WhatsApp-Native Digital Production Twin & AI Floor Manager for Pakistani Micro-Factories**
> Built for **AWSome Build Hackathon 1.0 — "Karobar, Redefined"**

Karkhana Pulse turns messy Roman Urdu voice notes, defect photos, and WhatsApp group chats into a live **Digital Production Twin** with deterministic rupee-impact quantification and durable **AWS Step Functions Human-in-the-Loop (HITL)** approval gates.

---

## 1. Elevator Pitch & Problem Statement

Manufacturing SMEs account for **~12% of Pakistan's SME base yet drive ~30% of national exports** (textiles, apparel stitching, leather, surgical, and sports goods). Inside a typical 10–40 machine stitching unit in Faisalabad, Sialkot, Karachi, or Lahore, traditional ERPs fail on day one—floor supervisors (*masters*) and piece-rate artisans (*karigars*) coordinate entirely on **clipboards, handwritten *parchis*, and WhatsApp voice notes**.

When a Juki machine oil seal leaks at 10:00 AM, staining 15 export polo shirts and dropping navy pique fabric below reorder threshold, the workshop owner often finds out **too late**:
- **Export air-cargo cutoffs are breached**, triggering **PKR 45,000+** buyer late penalties.
- **Hidden cascade delays** quietly slip downstream orders sharing the same stitching line.
- **Manual piece-rate ledgers** create painful wage disputes and arbitrary deductions for *karigars*.

**Karkhana Pulse meets the factory floor where it already lives:** floor staff speak in natural Roman Urdu / Urdu and snap fabric photos from a zero-training mobile PWA (`/floor`), while the workshop owner sees real-time bottlenecks, exact PKR risk vs. recovery cost, and one-tap HITL sign-off in the Control Tower (`/owner`).

---

## 2. Core Capabilities (5 Pillars)

| Pillar | What It Does | Key Engineering Guarantee |
| --- | --- | --- |
| **1. Day-0 Zero-Training Bootstrap** | Seeds a complete Digital Production Twin in <60s from an existing WhatsApp `.txt` export or a photo of a handwritten order register (*parchi*). | Extracts orders, *karigar* piece-rates, and raw material stock while enforcing `isSyntheticData: true` and synthetic `+92-300-0000XXX` phone normalization. |
| **2. Multimodal Urdu & Vision QC** | Ingests Roman Urdu text, Urdu voice notes (`Amazon Bedrock Converse Audio — mistral.voxtral-small-24b-2507`), and fabric defect photos (`Amazon Bedrock Converse — global.amazon.nova-2-lite-v1:0`). | Classifies irreversible `SCRAP` (oil stains, tears, burns) vs. `REWORKABLE` (loose threads) and maps replacement fabric SKUs automatically. |
| **3. Deterministic Ripple-Effect Profit Shield** | Computes exact station throughput drops, ETA cascades across peer orders, cutoff breaches, raw-material shortfalls, and optimal slack-*karigar* reassignments. | **Zero LLM Math:** Pure-Python deterministic engines (`agents/app/engines/`) are the sole source of financial & schedule truth; Bedrock only extracts intake facts and polishes bilingual prose. |
| **4. Fair *Karigar* Piece-Rate Ledger** | Automatically credits completed piece-rate batches to daily worker wages and generates one-click bilingual (Roman Urdu / English) WhatsApp pay slips. | **Zero Auto-Docking Guardrail:** Defect reports *never* auto-deduct from `accruedWagePkr`; disputed amounts isolate into `pendingReworkHoldPkr` for explicit owner HITL review. |
| **5. Durable AWS Step Functions HITL** | Every risky operational action (overtime reassignment, supplier PO, buyer delay notice, wage review) pauses on `waitForTaskToken` until the owner clicks **Approve**, **Edit & Approve**, or **Reject**. | **Strict Token Isolation:** Server-side `taskToken` values live strictly in DynamoDB (`InternalApprovalRecord`) and are stripped via `.to_public()` before any HTTP or WebSocket response. |

---

## 3. AWS Cloud-Native Architecture

### Mermaid Diagram

```mermaid
flowchart LR
    subgraph Clients["Mobile & Desktop PWA (AWS Amplify Hosting)"]
        Floor["/floor — Floor Master PWA<br/>(Voice + Defect Photo + Roman Urdu)"]
        Owner["/owner — Owner Control Tower<br/>(4-Stage Twin + Profit Shield + HITL)"]
    end

    subgraph Edge["Amazon API Gateway & Compute"]
        APIGW["API Gateway HTTP API<br/>+ WebSocket API (/ws/live)"]
        Backend["FastAPI + LangGraph 1.x<br/>(AWS App Runner / Lambda)"]
    end

    subgraph AI["Multimodal AI & Deterministic Core (ap-southeast-2)"]
        Voxtral["Amazon Bedrock Audio STT<br/>(mistral.voxtral-small-24b-2507)<br/>Converse audio block"]
        Bedrock["Amazon Bedrock<br/>(global.amazon.nova-2-lite-v1:0)<br/>Intake + Vision + Bilingual Comms"]
        Engines["Pure-Python Engines<br/>(Ripple + Profit Shield + Wages)<br/>Zero LLM Math"]
    end

    subgraph State["Durable State, Media & HITL Orchestration"]
        S3["Amazon S3<br/>(Pre-Signed Media Upload/Preview)"]
        DDB["Amazon DynamoDB + Streams<br/>(Orders, Workers/Stock, Events, Approvals)"]
        SFN["AWS Step Functions<br/>(Standard Workflow · waitForTaskToken)"]
    end

    Floor -- "1. Pre-signed PUT" --> S3
    Floor -- "2. POST /api/floor-event" --> APIGW --> Backend
    Backend -- "Audio STT (Converse)" --> Voxtral
    Voxtral -. "Reads audio bytes" .-> S3
    Backend -- "Multimodal Intake & Comms" --> Bedrock
    Bedrock -. "Defect photo bytes" .-> S3
    Backend --> Engines
    Engines --> DDB
    Backend -- "StartExecution" --> SFN
    SFN -- "Store taskToken" --> DDB
    DDB -- "DDB Streams -> WS Push" --> APIGW
    APIGW -- "Live camelCase deltas" --> Owner
    Owner -- "3. POST /api/approvals/{id}/decision" --> APIGW
    Backend -- "SendTaskSuccess / Failure" --> SFN
```

### Clean ASCII Architecture Fallback

```text
+----------------------------------+        +----------------------------------------+
|  /floor (Mobile PWA · Amplify)   |        |  /owner (Control Tower · Amplify)      |
|  Voice · Defect Photo · Urdu     |        |  Kanban Twin · Wages · HITL Drawer     |
+----------------+-----------------+        +-------------------+--------------------+
                 | 1. Pre-signed PUT -> S3                      ^  |
                 | 2. POST /api/floor-event                     |  | 3. Approve / Edit / Reject
                 v                                  WS Push     |  v
+------------------------------------------------------------------------------------+
|              Amazon API Gateway (HTTP API + WebSocket API /ws/live)                |
+-----------------------------------------+------------------------------------------+
                                          |
                                          v
+------------------------------------------------------------------------------------+
|        FastAPI + LangGraph 1.x Pipeline (AWS App Runner / ECS / Lambda)            |
|                                                                                    |
|  [ingest_media] ---> [intake_agent] ---> [deterministic_engines] ---> [recovery]   |
|    S3 + Transcribe     Bedrock Nova 2      Pure Python (ZERO LLM        Bedrock    |
|       (ur-PK)          Vision + JSON        math mutation!)             Bilingual  |
+------------------------+---------------------------+-------------------------------+
                         |                           |
                         v                           v
      +--------------------------------+   +-------------------------------------+
      | Amazon DynamoDB + DDB Streams  |   | AWS Step Functions (Standard)       |
      | Orders · Workers · Stock       |   | waitForTaskToken HITL Gate          |
      | FloorEvents · PendingApprovals |<->| SendTaskSuccess / SendTaskFailure   |
      +--------------------------------+   +-------------------------------------+
```

### Why Each AWS Service Earns Its Keep

| AWS Service | Role in Karkhana Pulse |
| --- | --- |
| **Amazon Bedrock (`global.amazon.nova-2-lite-v1:0`)** | Single multimodal Converse model handling messy Roman Urdu extraction, fabric defect Vision QC, Day-0 *parchi* OCR, and batched bilingual draft polishing with strict Pydantic JSON validation + 1-retry repair. |
| **Amazon Bedrock Audio (`mistral.voxtral-small-24b-2507`)** | Transcribes noisy workshop Urdu/Roman-Urdu voice notes directly via `bedrock-runtime` Converse `audio` blocks (`STT_MODE=bedrock_audio`)—zero polling latency and resilient to AWS Organization SCP restrictions on Transcribe. |
| **Amazon S3** | Direct browser-to-S3 pre-signed `PUT` uploads for voice notes and defect photos, plus short-lived pre-signed `GET` preview URLs (keeps media bytes off API Gateway payloads). |
| **Amazon DynamoDB + Streams** | Low-latency workshop state persistence across `Orders`, `WorkersStock`, `FloorEvents`, `PendingApprovals` (with isolated `taskToken`), and `WsConnections` for real-time WebSocket fan-out. |
| **AWS Step Functions (`waitForTaskToken`)** | Durable, auditable pause/resume execution gate for every financial or buyer-facing action—survives hours between floor incident and owner sign-off with zero polling compute cost. |
| **Amazon API Gateway (HTTP + WebSockets)** | Unified HTTPS ingress and real-time bidirectional `/ws/live` sync between `/floor` phones and `/owner` screens. |
| **AWS App Runner / Lambda (`Dockerfile` & `lambda_handler.py`)** | Zero-ops container or ASGI serverless execution for the FastAPI + LangGraph workflow. |
| **AWS Amplify Hosting (`amplify.yml`)** | Managed Next.js App Router monorepo hosting (`appRoot: web`) with HTTPS required for mobile `MediaRecorder` microphone access and PWA installation. |

---

## 4. Responsible Design & Hackathon Compliance

- **Synthetic Data Notice (Zero Real PII):** All workshop data in this repository (`Al-Faisal Stitching & Export Workshop — Synthetic Data`), including orders (`ORD-401`–`ORD-406`), *karigar* rosters, wage rates, WhatsApp chat exports, synthetic defect swatches (`oil_stain_polo.png`), and phone numbers (`+92-300-0000XXX`), is **100% synthetic** and explicitly tagged with `isSyntheticData: true` across API responses, database snapshots, and UI badges.
- **Human-in-the-Loop Guarantee:** Karkhana Pulse **never** executes irreversible actions autonomously:
  - *Karigar* wages are **never auto-docked** on defect reports (Fair Worker Guardrail).
  - Supplier Purchase Orders (`SUPPLIER_PO`) and overtime spend (`OVERTIME_REASSIGN`) require explicit owner approval.
  - External buyer notifications (`BUYER_DELAY_NOTICE`) are always editable and gated behind owner sign-off.
- **Security Invariant:** Public `ApprovalCard` payloads expose `stepFunctionExecutionArn` for transparency and auditability, while raw Step Functions `taskToken` credentials remain strictly server-side and are verified absent by automated tests and smoke scripts.
- **Code Originality Disclosure:** Karkhana Pulse was designed and built during **AWSome Build Hackathon 1.0** using standard open-source frameworks and SDKs (FastAPI, LangGraph, Pydantic v2, boto3, Next.js App Router, React, Tailwind CSS, Framer Motion, and Lucide icons).
- **Editorial Photography Credits (`web/public/images/`):** Local workshop photography was sourced under free commercial-use open licenses via Openverse/Flickr: `hero-workshop.jpg` & `quality-check.jpg` by Ivan Radic (CC BY 2.0), `problem-floor.jpg` by Dejan Krsmanovic (CC BY 2.0), and `fabric-rolls.jpg` by Brentano Fabrics (Public Domain Mark 1.0).

---

## 5. Quickstart (Local Dev & AWS Cutover)

### Prerequisites
- Python `3.12+` (repo tested on `3.12` / `3.13`)
- Node.js `20+` & `npm`

### 5.1 Run Locally (Zero AWS Credentials Needed)

Default `.env` runs 100% offline with `STORAGE_MODE=local`, `LLM_MODE=local_fallback`, and `STT_MODE=local_fallback`:

```powershell
# 1. Backend setup (from repository root)
python -m venv .venv
.\.venv\Scripts\pip install -r agents/requirements.txt
copy .env.example .env

# 2. Start FastAPI backend on http://localhost:8000
.\.venv\Scripts\uvicorn agents.app.main:app --reload --port 8000
```

In a second terminal:

```powershell
# 3. Frontend Next.js PWA setup
cd web
npm ci
npm run dev
# Open http://localhost:3000 (Landing), /owner (Control Tower), /floor (Mobile PWA)
```

### 5.2 Run Automated Tests & Verification Suite

```powershell
# Full backend + contract + LangGraph + AWS adapter + adversarial stress tests
.\.venv\Scripts\pytest -v

# End-to-end cutover smoke verifier (in-process offline check)
.\.venv\Scripts\python.exe -m agents.scripts.smoke_test_e2e --in-process

# Frontend strict TypeScript & production Next.js build
cd web
npx tsc --noEmit
npm run build
```

### 5.3 AWS Live Cutover & Deployment Packaging

Production packaging files are ready for zero-friction deployment:
- **Backend Container (App Runner / ECS Fargate / Lambda Web Adapter):** [`agents/Dockerfile`](agents/Dockerfile) + [`.dockerignore`](.dockerignore)
  ```bash
  docker build -f agents/Dockerfile -t karkhana-pulse-api .
  ```
- **Optional Standard AWS Lambda ASGI Handler:** [`agents/lambda_handler.py`](agents/lambda_handler.py) (install `mangum>=0.19.0`, handler `agents.lambda_handler.handler`)
- **Frontend Hosting (AWS Amplify Monorepo):** [`amplify.yml`](amplify.yml) (`appRoot: web`)

Once AWS resources are provisioned and `.env` is configured (`AWS_REGION=ap-southeast-2`, `STORAGE_MODE=aws`, `LLM_MODE=bedrock`, `STT_MODE=bedrock_audio`), verify live cloud cutover:

```powershell
# 1. Verify live Amazon Bedrock Nova 2 Lite (Text, Vision QC, Day-0 Bootstrap)
.\.venv\Scripts\python.exe -m agents.scripts.smoke_test_bedrock

# 2. Verify full end-to-end production API + S3 upload + Step Functions HITL flow
.\.venv\Scripts\python.exe -m agents.scripts.smoke_test_e2e --api-url https://<your-aws-api-domain>
```

---

## 6. Monorepo Map & Documentation

| Directory / File | Responsibility |
| --- | --- |
| [`contracts/`](contracts/) | Locked shared contract: Pydantic v2 (`schemas.py`), TypeScript (`types.ts`), calibrated seed (`seed_workshop.json`), and wire spec (`API_CONTRACT.md`). |
| [`agents/`](agents/) | FastAPI backend (`app/main.py`), pure-Python deterministic engines (`app/engines/`), LangGraph 1.x agents (`app/graph/`), AWS & local adapters (`app/services/`), container/Lambda packaging, tests, and smoke scripts. |
| [`web/`](web/) | Next.js App Router + Tailwind CSS mobile-first PWA (`/`, `/floor`, `/owner`), manifest, and synthetic demo fixtures. |
| [`infra/`](infra/) | AWS SAM/CDK infrastructure definitions (S3, DynamoDB + Streams, Step Functions, API Gateway HTTP/WS, IAM). |
| [`amplify.yml`](amplify.yml) | AWS Amplify monorepo build spec targeting `web/`. |
