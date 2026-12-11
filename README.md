# Karkhana Pulse

> **WhatsApp-native Digital Production Twin & AI Floor Manager** for Pakistani micro-factories and stitching workshops — built for **AWSome Build Hackathon 1.0 ("Karobar, Redefined")**.

> [!NOTE]
> **Hackathon Compliance (Synthetic Data Only):** All workshop orders, worker (*karigar*) records, stock counts, phone numbers (`+92-300-0000xxx`), and WhatsApp chat fixtures in this repository are 100% synthetic and explicitly tagged with `isSyntheticData: true`. Zero real PII is stored or processed.

## Monorepo Architecture & Team Ownership

| Directory | Owner | Responsibility |
| --- | --- | --- |
| [`contracts/`](contracts/) | **Partner B (Shared Contract)** | Single source of truth: Pydantic v2 models (`schemas.py`), 1-to-1 TypeScript mirrors (`types.ts`), calibrated seed data (`seed_workshop.json`), API/WS/DDB/SFN handoff spec (`API_CONTRACT.md`), and contract validation tests (`test_contracts.py`). |
| [`agents/`](agents/) | **Partner B (Full-Stack & AI)** | FastAPI backend, deterministic production/ripple/wage engines (`app/engines/`), LangGraph 1.x agent orchestration (`app/graph/`), storage/AWS service adapters (`app/services/`), and synthetic demo fixtures (`fixtures/`). |
| [`web/`](web/) | **Partner B (Frontend PWA)** | Next.js App Router + TypeScript + Tailwind CSS mobile-first Floor & Owner Control Tower PWA. |
| [`infra/`](infra/) | **Partner A (AWS Specialist)** | AWS SAM/CDK stacks: S3, DynamoDB + Streams, API Gateway HTTP & WebSockets, AWS Step Functions (`waitForTaskToken`), Amazon Bedrock IAM, Amazon Transcribe, and AWS Amplify hosting. |

## Wire Format & Security Conventions

1. **Strict `camelCase` JSON:** Python models use idiomatic `snake_case` attributes backed by `CamelModel` (`alias_generator=to_camel`, `populate_by_name=True`). Every HTTP, WebSocket, DynamoDB, and TypeScript payload uses `camelCase`.
2. **HITL Task Token Isolation:** Public `ApprovalCard` objects expose `stepFunctionExecutionArn` only. Raw AWS Step Functions `taskToken` values exist strictly on server-side `InternalApprovalRecord` models and are never serialized to clients.

## Phase 0 Verification

```powershell
# 1. Verify shared Pydantic contracts, seed data, and fixtures
pytest contracts/test_contracts.py

# 2. Verify TypeScript strict compilation against contracts/types.ts
cd web
npx tsc --noEmit
```

## Documentation

- [API, WebSocket, DynamoDB & Step Functions Contract](contracts/API_CONTRACT.md)
- [AWS Infrastructure Ownership Notes](infra/README.md)
- [Synthetic Media Fixture Checklist](agents/fixtures/media/README.md)
