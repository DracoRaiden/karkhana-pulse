"""Build and publish the Karkhana Pulse Next.js PWA (`web/`) to AWS Amplify Hosting (`ap-southeast-2`).

Reads live `AmplifyAppId`, `AmplifyBranchName`, `NextPublicApiUrl`, and `NextPublicWsUrl`
from the deployed `KarkhanaPulseCore-dev` CloudFormation stack, builds the static PWA
export strictly on Drive E: (`web/out/`), packs `.tools/amplify_out.zip`, and deploys
it live via `aws amplify create-deployment` + `start-deployment`.
"""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
import time
import zipfile
from pathlib import Path

import boto3
import httpx

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
WEB_DIR = REPO_ROOT / "web"
OUT_DIR = WEB_DIR / "out"
ZIP_PATH = REPO_ROOT / ".tools" / "amplify_out.zip"
STACK_NAME = "KarkhanaPulseCore-dev"
REGION = "ap-southeast-2"


def get_stack_outputs() -> dict[str, str]:
    cfn = boto3.client("cloudformation", region_name=REGION)
    stacks = cfn.describe_stacks(StackName=STACK_NAME)["Stacks"]
    return {o["OutputKey"]: o["OutputValue"] for o in stacks[0].get("Outputs", [])}


def build_static_pwa(api_url: str, ws_url: str) -> Path:
    if OUT_DIR.exists():
        shutil.rmtree(OUT_DIR)

    env = os.environ.copy()
    env["NEXT_OUTPUT_EXPORT"] = "true"
    env["NEXT_PUBLIC_API_URL"] = api_url
    env["NEXT_PUBLIC_WS_URL"] = ws_url
    env["NEXT_TELEMETRY_DISABLED"] = "1"

    print(f"[1/3] Building Next.js PWA static export in {WEB_DIR} ...")
    print(f"      NEXT_PUBLIC_API_URL={api_url}")
    print(f"      NEXT_PUBLIC_WS_URL={ws_url}")

    npm_cmd = "npm.cmd" if os.name == "nt" else "npm"
    proc = subprocess.run([npm_cmd, "run", "build"], cwd=str(WEB_DIR), env=env, check=False)
    if proc.returncode != 0 or not OUT_DIR.is_dir():
        raise RuntimeError(f"Next.js static build failed (rc={proc.returncode})")

    ZIP_PATH.parent.mkdir(parents=True, exist_ok=True)
    if ZIP_PATH.exists():
        ZIP_PATH.unlink()

    with zipfile.ZipFile(ZIP_PATH, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for file_path in sorted(OUT_DIR.rglob("*")):
            if not file_path.is_file():
                continue
            arcname = file_path.relative_to(OUT_DIR).as_posix()
            zf.write(file_path, arcname)

    size_mb = ZIP_PATH.stat().st_size / (1024 * 1024)
    print(f"[2/3] Packed PWA static bundle: {ZIP_PATH} ({size_mb:.2f} MB)")
    return ZIP_PATH


def publish_to_amplify(app_id: str, branch_name: str, zip_path: Path) -> str:
    amp = boto3.client("amplify", region_name=REGION)
    dep = amp.create_deployment(appId=app_id, branchName=branch_name)
    job_id = dep["jobId"]
    zip_upload_url = dep["zipUploadUrl"]

    print(f"[3/3] Uploading bundle to AWS Amplify (appId={app_id}, branch={branch_name}, jobId={job_id}) ...")
    with httpx.Client(timeout=120.0) as http:
        put_res = http.put(zip_upload_url, content=zip_path.read_bytes())
        if put_res.status_code not in (200, 201, 204):
            raise RuntimeError(f"Amplify zip PUT failed ({put_res.status_code}): {put_res.text[:200]}")

    amp.start_deployment(appId=app_id, branchName=branch_name, jobId=job_id)

    deadline = time.time() + 180
    last_status = "PENDING"
    while time.time() < deadline:
        job = amp.get_job(appId=app_id, branchName=branch_name, jobId=job_id)["job"]
        last_status = job["summary"]["status"]
        if last_status == "SUCCEED":
            return job_id
        if last_status in {"FAILED", "CANCELLED"}:
            raise RuntimeError(f"Amplify deployment job {job_id} ended with status {last_status}")
        time.sleep(2.5)
    raise TimeoutError(f"Timed out waiting for Amplify deployment {job_id} (last status={last_status})")


def main() -> None:
    outputs = get_stack_outputs()
    app_id = outputs["AmplifyAppId"]
    branch_name = outputs["AmplifyBranchName"]
    api_url = outputs["NextPublicApiUrl"]
    ws_url = outputs["NextPublicWsUrl"]
    public_url = outputs["PublicFrontendUrl"].rstrip("/")

    zip_path = build_static_pwa(api_url=api_url, ws_url=ws_url)
    job_id = publish_to_amplify(app_id=app_id, branch_name=branch_name, zip_path=zip_path)

    print("\n=== AWS AMPLIFY PWA DEPLOYMENT SUCCEEDED ===")
    print(f"Amplify Job ID:  {job_id}")
    print(f"Landing Page:    {public_url}/")
    print(f"Floor Master:    {public_url}/floor/")
    print(f"Owner Tower:     {public_url}/owner/")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"\n[AMPLIFY DEPLOY FAILED] {exc}", file=sys.stderr)
        sys.exit(1)
