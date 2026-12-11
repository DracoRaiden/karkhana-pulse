# Karkhana Pulse — Shared API, WebSocket, DynamoDB & Step Functions Contract

> **Audience:** Partner A (AWS Infrastructure `/infra`) & Partner B (Backend `/agents` + Frontend `/web`).  
> **Source of Truth:** [`contracts/schemas.py`](schemas.py) and [`contracts/types.ts`](types.ts).

## Non-Negotiable Rules

1. **Strict `camelCase` JSON everywhere:** Every HTTP request/response, WebSocket frame, DynamoDB item attribute, and Step Functions payload uses `camelCase`.
2. **Task Token Isolation (Security):** Raw AWS Step Functions `taskToken` values live **only** inside DynamoDB (`PendingApprovals`) and server-side `InternalApprovalRecord`. They must **never** appear in `GET /api/state`, `POST /api/floor-event`, `POST /api/approvals/{approvalId}/decision`, or any WebSocket event. Public `ApprovalCard` objects expose `stepFunctionExecutionArn` only.
3. **Synthetic Data Compliance (Rule 4):** Every snapshot includes `"isSyntheticData": true`, synthetic entity names, and test phone numbers matching `+92-300-0000XXX`.

---

## 1. Locked HTTP & WebSocket Endpoints (6 Routes + Demo Reset)

| Method & Path | Purpose | Request Schema | Response Schema |
| --- | --- | --- | --- |
| `POST /api/upload-url` | Generate pre-signed S3 PUT URL for voice, defect photo, or chat export | `UploadUrlRequest` | `UploadUrlResponse` |
| `POST /api/bootstrap` | Day-0 Twin initialization from WhatsApp chat export, parchi photo, or sample fixture | `BootstrapRequest` | `BootstrapResponse` |
| `POST /api/floor-event` | Submit voice/text/photo floor update; runs multimodal triage, deterministic engines, and HITL generation | `FloorEventRequest` | `FloorEventResponse` |
| `GET /api/state` | Fetch complete `WorkshopStateSnapshot` for initial load / reconnect recovery | *(none)* | `WorkshopStateSnapshot` |
| `POST /api/approvals/{approvalId}/decision` | Owner approves, edits+approves, or rejects a pending card; invokes Step Functions `SendTaskSuccess` / `SendTaskFailure` | `ApprovalDecisionRequest` | `ApprovalDecisionResponse` |
| `WSS /live` (local: `ws://localhost:8000/ws/live`) | Real-time state delta push to Owner Control Tower & Floor PWA | *(connect)* | `WebSocketDelta` frames |
| `POST /api/reset-demo` | Reset workshop state to calibrated `contracts/seed_workshop.json` and broadcast `WORKSHOP_RESET` | *(empty JSON `{}`)* | `WorkshopStateSnapshot` |

---

## 2. Exact Sample `camelCase` Payloads

### `POST /api/upload-url`
**Request:**
```json
{
  "filename": "oil_stain_polo.jpg",
  "contentType": "image/jpeg",
  "mediaType": "image"
}
```
**Response (`200 OK`):**
```json
{
  "uploadUrl": "https://karkhana-pulse-media-dev.s3.us-east-1.amazonaws.com/uploads/image/20261218-oil_stain_polo.jpg?X-Amz-Signature=...",
  "s3Key": "uploads/image/20261218-oil_stain_polo.jpg",
  "expiresInSeconds": 300
}
```

### `POST /api/bootstrap`
**Request:**
```json
{
  "chatText": null,
  "imageS3Key": null,
  "useSampleFixture": true
}
```
**Response (`200 OK`):**
```json
{
  "ordersSeeded": 6,
  "workersSeeded": 8,
  "stockSeeded": 5,
  "state": {
    "workshopName": "Al-Faisal Stitching & Export Workshop (Synthetic Data)",
    "isSyntheticData": true,
    "orders": [],
    "workers": [],
    "stock": [],
    "pendingApprovals": [],
    "resolvedApprovals": [],
    "floorEvents": [],
    "pkrSavedToday": 12500,
    "pkrAtRisk": 0,
    "lastUpdated": "2026-12-18T10:00:00+05:00"
  }
}
```

### `POST /api/floor-event`
**Request:**
```json
{
  "text": "Master Tariq ki machine jam ho gayi, Order 402 ke 15 pieces pe oil stain aa gaya",
  "audioS3Key": null,
  "imageS3Key": "uploads/image/20261218-oil_stain_polo.jpg",
  "station": "STITCHING",
  "submittedBy": "Master Tariq"
}
```
**Response (`200 OK`):**
```json
{
  "parsedEvent": {
    "eventId": "evt-20261218-001",
    "rawText": "Master Tariq ki machine jam ho gayi, Order 402 ke 15 pieces pe oil stain aa gaya",
    "transcript": null,
    "station": "STITCHING",
    "submittedBy": "Master Tariq",
    "orderCode": "ORD-402",
    "stageFrom": "STITCHING",
    "stageTo": "STITCHING",
    "goodQty": 0,
    "defectAssessment": {
      "severity": "SCRAP",
      "defectQty": 15,
      "defectType": "machine_oil_stain",
      "extraMaterialSku": "MAT-01",
      "extraMaterialQty": 11.25,
      "imageS3Key": "uploads/image/20261218-oil_stain_polo.jpg",
      "imagePreviewUrl": "https://karkhana-pulse-media-dev.s3.us-east-1.amazonaws.com/...",
      "confidence": 0.93,
      "notes": "Heavy dark oil stain on chest panels; non-washable under export AQL 1.5."
    },
    "workerName": "Master Tariq",
    "machineDown": true,
    "workerAbsent": false,
    "createdAt": "2026-12-18T10:12:00+05:00"
  },
  "rippleImpact": {
    "primaryOrderCode": "ORD-402",
    "bottleneckStation": "STITCHING",
    "delayHours": 7.5,
    "cutoffBreached": true,
    "cascadedOrderCodes": [],
    "penaltyAtRiskPkr": 45000,
    "scrapMaterialCostPkr": 7313,
    "totalPkrAtRisk": 52313,
    "summary": "ORD-402 air-cargo deadline breached by 1.5h unless a stitching karigar is reassigned from slack order ORD-405."
  },
  "createdApprovals": [
    {
      "approvalId": "apr-20261218-001",
      "actionType": "OVERTIME_REASSIGN",
      "status": "PENDING",
      "stepFunctionExecutionArn": "arn:aws:states:us-east-1:000000000000:execution:karkhana-hitl:apr-20261218-001",
      "orderCode": "ORD-402",
      "title": "Reassign Sajid (W-04) from ORD-405 + 4h Overtime on ORD-402",
      "contextSummary": "Protects PKR 45,000 Nordic Wear penalty at PKR 1,680 overtime cost (net PKR 43,320 saved).",
      "fixCostPkr": 1680,
      "pkrProtected": 45000,
      "netPkrSaved": 43320,
      "draftMessageEn": "Sajid, please shift from ORD-405 to ORD-402 immediately with 4h approved overtime to recover 15 replacement polos.",
      "draftMessageRomanUrdu": "Sajid bhai, foran ORD-405 se shift ho kar ORD-402 ke 15 replacement polos par lag jayein, 4 ghante overtime approve kar diya gaya hai.",
      "proposedPayload": {
        "fromOrderCode": "ORD-405",
        "toOrderCode": "ORD-402",
        "workerId": "W-04",
        "overtimeHours": 4
      },
      "imagePreviewUrl": "https://karkhana-pulse-media-dev.s3.us-east-1.amazonaws.com/...",
      "createdAt": "2026-12-18T10:12:02+05:00",
      "resolvedAt": null,
      "auditTrail": [
        {
          "timestamp": "2026-12-18T10:12:02+05:00",
          "actor": "karkhana-ai",
          "action": "APPROVAL_CREATED",
          "details": "Generated via Ripple Recovery Engine after ORD-402 oil stain."
        }
      ]
    }
  ],
  "updatedState": { "...": "Full WorkshopStateSnapshot" }
}
```

### `GET /api/state` & `POST /api/reset-demo`
Returns the full `WorkshopStateSnapshot` object (same shape as `contracts/seed_workshop.json`).

### `POST /api/approvals/{approvalId}/decision`
**Request:**
```json
{
  "decision": "EDIT_APPROVE",
  "editedMessage": "Sajid bhai, foran ORD-402 par shift ho jayein, 4 ghante overtime aur dinner allowance approve hai.",
  "editedPayload": {
    "overtimeHours": 4
  },
  "ownerNote": "Confirmed with Tariq that spare Juki machine #4 is ready."
}
```
**Response (`200 OK`):**
```json
{
  "approval": {
    "approvalId": "apr-20261218-001",
    "actionType": "OVERTIME_REASSIGN",
    "status": "EDITED_APPROVED",
    "stepFunctionExecutionArn": "arn:aws:states:us-east-1:000000000000:execution:karkhana-hitl:apr-20261218-001",
    "orderCode": "ORD-402",
    "title": "Reassign Sajid (W-04) from ORD-405 + 4h Overtime on ORD-402",
    "contextSummary": "Protects PKR 45,000 Nordic Wear penalty at PKR 1,680 overtime cost (net PKR 43,320 saved).",
    "fixCostPkr": 1680,
    "pkrProtected": 45000,
    "netPkrSaved": 43320,
    "draftMessageEn": "Sajid, please shift from ORD-405 to ORD-402 immediately with 4h approved overtime to recover 15 replacement polos.",
    "draftMessageRomanUrdu": "Sajid bhai, foran ORD-402 par shift ho jayein, 4 ghante overtime aur dinner allowance approve hai.",
    "proposedPayload": {
      "fromOrderCode": "ORD-405",
      "toOrderCode": "ORD-402",
      "workerId": "W-04",
      "overtimeHours": 4
    },
    "imagePreviewUrl": null,
    "createdAt": "2026-12-18T10:12:02+05:00",
    "resolvedAt": "2026-12-18T10:13:15+05:00",
    "auditTrail": []
  },
  "updatedState": { "...": "Full WorkshopStateSnapshot" }
}
```

### `WSS /live` (Server-to-Client Push Frame)
```json
{
  "type": "APPROVAL_CREATED",
  "timestamp": "2026-12-18T10:12:02+05:00",
  "payload": {
    "approvalId": "apr-20261218-001",
    "orderCode": "ORD-402",
    "actionType": "OVERTIME_REASSIGN"
  }
}
```
Supported `type` values: `ORDER_UPDATED`, `APPROVAL_CREATED`, `APPROVAL_RESOLVED`, `WAGE_UPDATED`, `STOCK_UPDATED`, `FLOOR_EVENT_LOGGED`, `WORKSHOP_RESET`.

---

## 3. Recommended DynamoDB Tables & Key Schema (Partner A)

Enable **DynamoDB Streams (`NEW_AND_OLD_IMAGES`)** on `Orders`, `WorkersAndStock`, `FloorEvents`, and `PendingApprovals` so a lightweight broadcaster Lambda can fan out `WebSocketDelta` frames to connected `WebSocketConnections` clients.

| Table Name (Env Var) | Partition Key (PK) | Sort Key (SK) | Notes |
| --- | --- | --- | --- |
| `Orders` (`DDB_ORDERS_TABLE`) | `orderCode` (`S`) | *(none)* | Stores serialized `Order` (`camelCase`). |
| `WorkersAndStock` (`DDB_WORKERS_STOCK_TABLE`) | `entityType` (`S`: `"WORKER"` \| `"STOCK"` \| `"META"`) | `entityId` (`S`: `workerId`, `sku`, or `"WORKSHOP"`) | Single-table store for `Worker`, `MaterialStock`, and workshop-level counters (`pkrSavedToday`, `pkrAtRisk`, `lastUpdated`). |
| `FloorEvents` (`DDB_FLOOR_EVENTS_TABLE`) | `workshopId` (`S`, default `"al-faisal-synthetic"`) | `createdAt#eventId` (`S`) | Chronological floor feed of `FloorEventParsed` items. |
| `PendingApprovals` (`DDB_APPROVALS_TABLE`) | `approvalId` (`S`) | *(none)* | Stores `InternalApprovalRecord` including private `taskToken`. **Never project `taskToken` to API/WebSocket consumers.** |
| `WebSocketConnections` (`DDB_WS_CONNECTIONS_TABLE`) | `connectionId` (`S`) | *(none)* | Active API Gateway WebSocket connections (optional TTL 24h). |

---

## 4. AWS Step Functions (`waitForTaskToken`) Standard Workflow Contract

State Machine ARN env var: `STEP_FUNCTIONS_HITL_ARN` (Standard Workflow).

### A. Execution Start Input (Sent by Backend when Creating an Approval)
```json
{
  "approvalId": "apr-20261218-001",
  "actionType": "OVERTIME_REASSIGN",
  "orderCode": "ORD-402",
  "title": "Reassign Sajid (W-04) from ORD-405 + 4h Overtime on ORD-402",
  "fixCostPkr": 1680,
  "pkrProtected": 45000,
  "netPkrSaved": 43320,
  "proposedPayload": {
    "fromOrderCode": "ORD-405",
    "toOrderCode": "ORD-402",
    "workerId": "W-04",
    "overtimeHours": 4
  }
}
```

### B. `WaitForOwnerApproval` Task State (`arn:aws:states:::dynamodb:updateItem.waitForTaskToken` or Lambda `.waitForTaskToken`)
When the workflow enters the `WaitForOwnerApproval` state, Step Functions pauses and persists:
- `taskToken` (`$$.Task.Token`)
- `stepFunctionExecutionArn` (`$$.Execution.Id`)
into `PendingApprovals` keyed by `approvalId`.

### C. Callback on Owner Decision (`POST /api/approvals/{approvalId}/decision`)
The backend looks up `taskToken` from `PendingApprovals` server-side and invokes:

1. **If `decision` is `APPROVE` or `EDIT_APPROVE` -> `states:SendTaskSuccess`:**
   ```json
   {
     "approvalId": "apr-20261218-001",
     "decision": "EDIT_APPROVE",
     "status": "EDITED_APPROVED",
     "finalMessage": "Sajid bhai, foran ORD-402 par shift ho jayein...",
     "finalPayload": {
       "fromOrderCode": "ORD-405",
       "toOrderCode": "ORD-402",
       "workerId": "W-04",
       "overtimeHours": 4
     },
     "ownerNote": "Confirmed with Tariq that spare Juki machine #4 is ready.",
     "resolvedAt": "2026-12-18T10:13:15+05:00"
   }
   ```
2. **If `decision` is `REJECT` -> `states:SendTaskFailure`:**
   - `error`: `"OwnerRejectedApproval"`
   - `cause`: JSON string `{"approvalId": "apr-20261218-001", "decision": "REJECT", "ownerNote": "...", "resolvedAt": "..."}`
