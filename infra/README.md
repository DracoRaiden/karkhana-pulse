# AWS Infrastructure (`/infra`) — Partner A Ownership

This directory is owned by **Partner A (AWS Specialist)** for the **AWSome Build Hackathon 1.0** deployment stack:

- **IaC:** AWS SAM or AWS CDK
- **Storage & State:** Amazon S3 (pre-signed media uploads) + Amazon DynamoDB (with Streams enabled)
- **API & Realtime:** Amazon API Gateway (HTTP API + WebSocket API `WSS /live`)
- **HITL Orchestration:** AWS Step Functions Standard Workflow (`waitForTaskToken`)
- **AI Services & IAM:** Amazon Bedrock (`us.amazon.nova-2-lite-v1:0`) + Amazon Transcribe (`ur-PK`)
- **Frontend Hosting:** AWS Amplify (building from `/web`)

## Contract Reference (Start Here)

All API endpoints, `camelCase` JSON payloads, DynamoDB table/key schemas, and Step Functions input/output contracts are locked in:

👉 **[`../contracts/API_CONTRACT.md`](../contracts/API_CONTRACT.md)**
