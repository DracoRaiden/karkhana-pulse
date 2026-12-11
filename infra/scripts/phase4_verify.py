"""End-to-End Live Verification Suite for Karkhana Pulse Phase 4 (`ap-southeast-2`).

Tests ALL 7 locked contract endpoints LIVE against the PUBLIC deployed AWS API Gateway
HTTP API (`NEXT_PUBLIC_API_URL`) and WebSocket API (`NEXT_PUBLIC_WS_URL`) with ZERO
local backend process running:

1. `GET /health` -> verifies `storageMode="aws"`, `llmMode="bedrock"`, `sttMode="bedrock_audio"`, `awsReady=True`.
2. `POST /api/reset-demo` & `GET /api/state` -> verifies live DynamoDB hydration & zero `taskToken` leak.
3. `POST /api/bootstrap` (`useSampleFixture=True`) -> verifies Day-0 seeding over public HTTPS.
4. `POST /api/upload-url` + S3 pre-signed PUT (spoken `.webm` Opus + stained polo `.png`)
   -> `POST /api/floor-event` (voice + photo ONLY, zero `text`!) proving live cloud
   `.webm -> .wav` ffmpeg + Bedrock Voxtral STT + Nova 2 Lite Vision + LangGraph + Step Functions!
5. `POST /api/approvals/{approvalId}/decision` (`EDIT_APPROVE` + `409` duplicate guard)
   over public HTTPS + live `WSS /live` `APPROVAL_RESOLVED` frame + Step Functions `SUCCEEDED`.
6. Restores clean calibrated seed state (`POST /api/reset-demo`) ready for Phase 5 Amplify PWA.
"""

from __future__ import annotations

import io
import json
import math
import os
import struct
import subprocess
import sys
import tempfile
import threading
import time
import wave
from pathlib import Path
from typing import Any

import boto3
import httpx
import imageio_ffmpeg
from PIL import Image, ImageDraw
import websocket

STACK_NAME = "KarkhanaPulseCore-dev"
REGION = "ap-southeast-2"


def get_stack_outputs() -> dict[str, str]:
    cfn = boto3.client("cloudformation", region_name=REGION)
    stacks = cfn.describe_stacks(StackName=STACK_NAME)["Stacks"]
    return {o["OutputKey"]: o["OutputValue"] for o in stacks[0].get("Outputs", [])}


def assert_no_task_token(obj: Any, label: str) -> None:
    dumped = json.dumps(obj)
    assert "taskToken" not in dumped and "task_token" not in dumped, (
        f"SECURITY VIOLATION ({label}): taskToken leaked!"
    )


class LiveWsCollector:
    def __init__(self, ws_url: str) -> None:
        self._ws = websocket.create_connection(ws_url, timeout=10)
        self.frames: list[dict[str, Any]] = []
        self._lock = threading.Lock()
        self._stop = False
        self._thread = threading.Thread(target=self._run, daemon=True)
        self._thread.start()

    def _run(self) -> None:
        while not self._stop:
            try:
                self._ws.settimeout(1.0)
                raw = self._ws.recv()
                if not raw:
                    continue
                frame = json.loads(raw)
                assert_no_task_token(frame, "WSS /live")
                with self._lock:
                    self.frames.append(frame)
            except (websocket.WebSocketTimeoutException, TimeoutError):
                continue
            except Exception:
                if not self._stop:
                    break

    def wait_for(self, predicate: Any, timeout_sec: float = 15.0) -> dict[str, Any]:
        deadline = time.time() + timeout_sec
        while time.time() < deadline:
            with self._lock:
                for f in self.frames:
                    if predicate(f):
                        return f
            time.sleep(0.25)
        with self._lock:
            seen = [(f.get("type"), (f.get("payload") or {}).get("approvalId")) for f in self.frames]
        raise TimeoutError(f"Timed out waiting for WebSocket frame. Seen: {seen}")

    def ping(self) -> None:
        self._ws.send(json.dumps({"action": "ping"}))
        self.wait_for(lambda f: f.get("type") == "PONG", timeout_sec=8.0)

    def close(self) -> None:
        self._stop = True
        try:
            self._ws.close()
        except Exception:
            pass
        self._thread.join(timeout=2.0)


def make_spoken_webm(workdir: Path) -> bytes:
    wav_path = workdir / "voice.wav"
    webm_path = workdir / "voice.webm"
    if os.name == "nt":
        ps_cmd = (
            "Add-Type -AssemblyName System.Speech; "
            "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer; "
            "$s.Rate = -1; "
            f"$s.SetOutputToWaveFile('{wav_path}'); "
            "$s.Speak('Master Tariq machine jam on Order 402, fifteen pieces have oil stain'); "
            "$s.Dispose()"
        )
        subprocess.run(["powershell", "-NoProfile", "-Command", ps_cmd], check=False, timeout=15)

    if not wav_path.exists() or wav_path.stat().st_size < 1000:
        with wave.open(str(wav_path), "wb") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(16000)
            frames = bytearray()
            for i in range(16000):
                frames.extend(struct.pack("<h", int(3000 * math.sin(2 * math.pi * 440 * i / 16000))))
            wf.writeframes(bytes(frames))

    ffmpeg_exe = imageio_ffmpeg.get_ffmpeg_exe()
    enc = subprocess.run(
        [
            ffmpeg_exe,
            "-hide_banner",
            "-loglevel",
            "error",
            "-y",
            "-i",
            str(wav_path),
            "-c:a",
            "libopus",
            "-b:a",
            "32k",
            str(webm_path),
        ],
        capture_output=True,
        timeout=15,
        check=False,
    )
    if enc.returncode != 0:
        raise RuntimeError(f"ffmpeg webm encode failed: {enc.stderr.decode(errors='replace')}")
    return webm_path.read_bytes()


def make_stained_polo_png() -> bytes:
    img = Image.new("RGB", (320, 320), color=(24, 38, 74))
    draw = ImageDraw.Draw(img)
    draw.ellipse([(100, 95), (220, 215)], fill=(10, 8, 6))
    draw.ellipse([(160, 155), (245, 235)], fill=(14, 10, 7))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def main() -> None:
    print(f"=== KARKHANA PULSE — PHASE 4 PUBLIC DEPLOYED API VERIFICATION ({REGION}) ===\n")
    outputs = get_stack_outputs()
    api_url = outputs["NextPublicApiUrl"].rstrip("/")
    ws_url = outputs["NextPublicWsUrl"]
    bucket_name = outputs["S3MediaBucket"]

    s3 = boto3.client("s3", region_name=REGION)
    sfn = boto3.client("stepfunctions", region_name=REGION)
    uploaded_keys: list[str] = []
    ws = LiveWsCollector(ws_url)
    temp_root = os.environ.get("TEMP") or tempfile.gettempdir()

    try:
        ws.ping()
        with httpx.Client(timeout=35.0) as http, tempfile.TemporaryDirectory(dir=temp_root) as tmpdir:
            # 1. Public GET /health
            t0 = time.perf_counter()
            h_res = http.get(f"{api_url}/health")
            dt_h = time.perf_counter() - t0
            assert h_res.status_code == 200, f"/health failed: {h_res.text}"
            h_data = h_res.json()
            assert h_data["status"] == "ok"
            assert h_data["storageMode"] == "aws"
            assert h_data["llmMode"] == "bedrock"
            assert h_data["sttMode"] == "bedrock_audio"
            assert h_data["awsReady"] is True
            print(f"[1/6] Public GET /health OK ({dt_h:.2f}s) -> {h_data}")

            # 2. Public POST /api/reset-demo & GET /api/state
            t1 = time.perf_counter()
            r_res = http.post(f"{api_url}/api/reset-demo", json={})
            dt_r = time.perf_counter() - t1
            assert r_res.status_code == 200, f"/api/reset-demo failed: {r_res.text}"
            assert_no_task_token(r_res.json(), "POST /api/reset-demo")

            s_res = http.get(f"{api_url}/api/state")
            assert s_res.status_code == 200, f"/api/state failed: {s_res.text}"
            state_snap = s_res.json()
            assert_no_task_token(state_snap, "GET /api/state")
            assert state_snap["isSyntheticData"] is True
            assert len(state_snap["orders"]) == 6
            assert len(state_snap["workers"]) == 8
            assert len(state_snap["stock"]) == 5
            print(
                f"[2/6] Public POST /api/reset-demo ({dt_r:.2f}s) & GET /api/state OK -> "
                f"6 orders, 8 workers, 5 stock SKUs, PKR {state_snap['pkrSavedToday']:,} saved"
            )

            # 3. Public POST /api/bootstrap (sample fixture)
            b_res = http.post(f"{api_url}/api/bootstrap", json={"useSampleFixture": True})
            assert b_res.status_code == 200, f"/api/bootstrap failed: {b_res.text}"
            b_data = b_res.json()
            assert b_data["ordersSeeded"] == 6 and b_data["workersSeeded"] == 8
            print(f"[3/6] Public POST /api/bootstrap OK -> seeded {b_data['ordersSeeded']} orders")

            # 4. Upload real spoken .webm (Opus) + stained polo .png -> Public POST /api/floor-event
            webm_bytes = make_spoken_webm(Path(tmpdir))
            png_bytes = make_stained_polo_png()

            up_audio = http.post(
                f"{api_url}/api/upload-url",
                json={"filename": "stage_voice.webm", "contentType": "audio/webm", "mediaType": "audio"},
            ).json()
            assert http.put(up_audio["uploadUrl"], content=webm_bytes, headers={"Content-Type": "audio/webm"}).status_code == 200
            uploaded_keys.append(up_audio["s3Key"])

            up_img = http.post(
                f"{api_url}/api/upload-url",
                json={"filename": "stage_stain.png", "contentType": "image/png", "mediaType": "image"},
            ).json()
            assert http.put(up_img["uploadUrl"], content=png_bytes, headers={"Content-Type": "image/png"}).status_code == 200
            uploaded_keys.append(up_img["s3Key"])

            # Voice + Photo ONLY (text=None) to prove full cloud multimodal ingestion!
            t2 = time.perf_counter()
            fe_res = http.post(
                f"{api_url}/api/floor-event",
                json={
                    "text": None,
                    "audioS3Key": up_audio["s3Key"],
                    "imageS3Key": up_img["s3Key"],
                    "station": "STITCHING",
                    "submittedBy": "Master Tariq",
                },
            )
            dt_fe = time.perf_counter() - t2
            assert fe_res.status_code == 200, f"/api/floor-event failed: {fe_res.text}"
            fe_data = fe_res.json()
            assert_no_task_token(fe_data, "POST /api/floor-event")
            parsed = fe_data["parsedEvent"]
            assert parsed["transcript"], f"Expected voice transcript, got: {parsed}"
            assert parsed["orderCode"] == "ORD-402", f"Expected ORD-402, got: {parsed}"
            approvals = fe_data["createdApprovals"]
            assert len(approvals) >= 1
            card = approvals[0]
            aid = card["approvalId"]
            exec_arn = card["stepFunctionExecutionArn"]
            assert exec_arn and ":execution:karkhana-hitl-dev:" in exec_arn

            ws.wait_for(
                lambda f: f.get("type") == "APPROVAL_CREATED"
                and (f.get("payload") or {}).get("approvalId") == aid
            )
            print(
                f"[4/6] Public Multimodal POST /api/floor-event OK ({dt_fe:.2f}s e2e!) -> "
                f"transcript=\"{parsed['transcript']}\", order={parsed['orderCode']}, "
                f"approvals={len(approvals)}"
            )

            # 5. Public POST /api/approvals/{approvalId}/decision (EDIT_APPROVE + 409 replay guard)
            time.sleep(0.8)  # allow T+0 token lambda to register
            t3 = time.perf_counter()
            dec_res = http.post(
                f"{api_url}/api/approvals/{aid}/decision",
                json={
                    "decision": "EDIT_APPROVE",
                    "editedMessage": "Sajid bhai, ORD-402 par shift ho jayein, 4h OT approved.",
                    "editedPayload": {"overtimeHours": 4},
                    "ownerNote": "Phase 4 live cloud verification.",
                },
            )
            dt_dec = time.perf_counter() - t3
            assert dec_res.status_code == 200, f"/decision failed: {dec_res.text}"
            dec_data = dec_res.json()
            assert_no_task_token(dec_data, "POST /decision")
            assert dec_data["approval"]["status"] == "EDITED_APPROVED"

            dup_res = http.post(f"{api_url}/api/approvals/{aid}/decision", json={"decision": "APPROVE"})
            assert dup_res.status_code == 409, f"Expected 409 replay guard, got {dup_res.status_code}"

            ws.wait_for(
                lambda f: f.get("type") == "APPROVAL_RESOLVED"
                and (f.get("payload") or {}).get("approvalId") == aid
            )

            for _ in range(20):
                d = sfn.describe_execution(executionArn=exec_arn)
                if d["status"] == "SUCCEEDED":
                    break
                time.sleep(0.4)
            assert d["status"] == "SUCCEEDED", f"SFN execution ended with {d['status']}"
            print(
                f"[5/6] Public POST /api/approvals/{aid}/decision OK ({dt_dec:.2f}s!) -> "
                f"EDITED_APPROVED, 409 Replay Guard OK, WS pushed, SFN SUCCEEDED"
            )

            # 6. Restore clean calibrated seed state for Phase 5 Amplify PWA
            clean_res = http.post(f"{api_url}/api/reset-demo", json={})
            assert clean_res.status_code == 200
            print("[6/6] Public Backend Restored to Clean Calibrated Seed State (Ready for Phase 5 Amplify)")

    finally:
        ws.close()
        for k in uploaded_keys:
            try:
                s3.delete_object(Bucket=bucket_name, Key=k)
            except Exception:
                pass

    print(f"\n=== ALL PHASE 4 PUBLIC CLOUD BACKEND CHECKS PASSED ({api_url}) ===")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"\n[PHASE 4 VERIFY FAILED] {exc}", file=sys.stderr)
        raise
