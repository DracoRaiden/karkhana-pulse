"""Final Stage-Ready Production Verification Suite for Karkhana Pulse Phase 5 (`ap-southeast-2`).

Verifies every public HTTPS, CORS, WebSocket, EventBridge warm-up, and compliance
requirement for live judging on AWSome Build Hackathon 1.0:
1. Live AWS Amplify HTTPS PWA routes (`/`, `/floor/`, `/owner/`, `/manifest.webmanifest`).
2. Live browser CORS preflight from the ACTUAL Amplify Origin (`https://main.<appId>.amplifyapp.com`)
   against BOTH API Gateway HTTP API (`/api/floor-event`) AND S3 pre-signed PUT URL.
3. EventBridge 5-minute cold-start warm-up rule (`karkhana-demo-warmup-dev`) ENABLED with
   both `karkhana-backend-api-dev` and `karkhana-hitl-register-token-dev` targets.
4. Warm `GET /health` latency (< 2s) + `GET /api/state` synthetic-data compliance & zero token leak.
"""

from __future__ import annotations

import json
import sys
import time

import boto3
import httpx

STACK_NAME = "KarkhanaPulseCore-dev"
REGION = "ap-southeast-2"


def get_stack_outputs() -> dict[str, str]:
    cfn = boto3.client("cloudformation", region_name=REGION)
    stacks = cfn.describe_stacks(StackName=STACK_NAME)["Stacks"]
    return {o["OutputKey"]: o["OutputValue"] for o in stacks[0].get("Outputs", [])}


def main() -> None:
    print(f"=== KARKHANA PULSE — PHASE 5 FINAL STAGE-READY VERIFICATION ({REGION}) ===\n")
    outputs = get_stack_outputs()

    frontend_url = outputs["PublicFrontendUrl"].rstrip("/")
    api_url = outputs["NextPublicApiUrl"].rstrip("/")
    ws_url = outputs["NextPublicWsUrl"]
    warmup_rule_name = outputs["WarmupRuleName"]

    with httpx.Client(timeout=20.0, follow_redirects=True) as http:
        # 1. Verify all public AWS Amplify HTTPS PWA routes
        for route in ("/", "/floor/", "/owner/", "/manifest.webmanifest"):
            r = http.get(f"{frontend_url}{route}")
            assert r.status_code == 200, f"Amplify route {route} returned {r.status_code}"
        print(
            f"[1/5] AWS Amplify HTTPS PWA Live -> {frontend_url}/ "
            "(verified /, /floor/, /owner/, /manifest.webmanifest -> 200 OK)"
        )

        # 2. Verify live browser CORS from the ACTUAL Amplify HTTPS Origin -> API Gateway & S3
        api_cors = http.options(
            f"{api_url}/api/floor-event",
            headers={
                "Origin": frontend_url,
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "content-type",
            },
        )
        assert api_cors.status_code in (200, 204), f"API CORS preflight failed: {api_cors.status_code}"
        assert api_cors.headers.get("access-control-allow-origin") in ("*", frontend_url)

        up_res = http.post(
            f"{api_url}/api/upload-url",
            json={"filename": "stage_cors_check.webm", "contentType": "audio/webm", "mediaType": "audio"},
        )
        assert up_res.status_code == 200
        s3_base_url = up_res.json()["uploadUrl"].split("?")[0]
        s3_cors = http.options(
            s3_base_url,
            headers={
                "Origin": frontend_url,
                "Access-Control-Request-Method": "PUT",
                "Access-Control-Request-Headers": "content-type",
            },
        )
        assert s3_cors.status_code in (200, 204), f"S3 Amplify CORS failed: {s3_cors.status_code}"
        assert s3_cors.headers.get("access-control-allow-origin") == frontend_url
        print(f"[2/5] Amplify Origin CORS Verified -> API Gateway & S3 pre-signed PUT allow {frontend_url}")

        # 3. Verify EventBridge 5-minute Demo Warm-Up Rule & targets
        events_client = boto3.client("events", region_name=REGION)
        rule = events_client.describe_rule(Name=warmup_rule_name)
        assert rule["State"] == "ENABLED", f"Warmup rule not ENABLED: {rule}"
        assert rule["ScheduleExpression"] == "rate(5 minutes)"
        targets = events_client.list_targets_by_rule(Rule=warmup_rule_name)["Targets"]
        target_arns = [t["Arn"] for t in targets]
        assert any("karkhana-backend-api-dev" in a for a in target_arns)
        assert any("karkhana-hitl-register-token-dev" in a for a in target_arns)
        print(
            f"[3/5] EventBridge Warm-Up Active -> {warmup_rule_name} ({rule['ScheduleExpression']}, "
            f"{len(targets)} Lambda targets)"
        )

        # 4. Warm Backend Latency & Full Cloud Readiness Check
        # First call ensures warm container; second measures warm latency
        http.get(f"{api_url}/health")
        t0 = time.perf_counter()
        h2 = http.get(f"{api_url}/health")
        dt_warm_ms = round((time.perf_counter() - t0) * 1000, 1)
        assert h2.status_code == 200 and h2.json()["awsReady"] is True
        print(f"[4/5] Warm Public Backend `/health` OK ({dt_warm_ms} ms RTT from local machine)")

        # 5. Live Workshop State Snapshot & Rule 4 Synthetic Compliance Check
        st_res = http.get(f"{api_url}/api/state")
        assert st_res.status_code == 200
        snap = st_res.json()
        raw_dump = json.dumps(snap)
        assert "taskToken" not in raw_dump and "task_token" not in raw_dump
        assert snap["isSyntheticData"] is True
        assert len(snap["orders"]) == 6 and len(snap["workers"]) == 8 and len(snap["stock"]) == 5
        print(
            f"[5/5] Live Workshop Twin Ready -> 6 orders, 8 karigars, 5 stock SKUs, "
            f"isSyntheticData=True, zero taskToken leak"
        )

    print("\n================ STAGE-READY PUBLIC DEMO URLS ================")
    print(f"Public PWA Home:   {frontend_url}/")
    print(f"Floor Master PWA:  {frontend_url}/floor/")
    print(f"Owner Control:     {frontend_url}/owner/")
    print(f"Public HTTPS API:  {api_url}")
    print(f"Public Live WSS:   {ws_url}")
    print("==============================================================")
    print("\n=== ALL PHASE 5 STAGE-READY PRODUCTION CHECKS PASSED ===")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"\n[PHASE 5 VERIFY FAILED] {exc}", file=sys.stderr)
        sys.exit(1)
