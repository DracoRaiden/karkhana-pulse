"""Build Linux x86_64 (Python 3.12) FastAPI + LangGraph + Mangum Lambda Layer on Drive E:.

Installs pure-Linux `manylinux2014_x86_64` / `py3-none-any` wheels into
`.tools/lambda_layers/backend_deps_build/python` (excluding `boto3`/`botocore`
which are pre-installed in AWS Lambda Python 3.12) and packs them into
`.tools/lambda_layers/backend_deps_linux_x64.zip`.
"""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
LAYERS_DIR = REPO_ROOT / ".tools" / "lambda_layers"
BUILD_ROOT = LAYERS_DIR / "backend_deps_build"
PYTHON_DIR = BUILD_ROOT / "python"
OUT_ZIP = LAYERS_DIR / "backend_deps_linux_x64.zip"

# Dependencies needed by `agents/` + `contracts/` + Mangum on AWS Lambda Python 3.12
# (boto3, botocore, s3transfer, jmespath, urllib3, python-dateutil are preinstalled in Lambda).
LAMBDA_PACKAGES = [
    "fastapi>=0.115.0",
    "pydantic>=2.9,<3.0",
    "langgraph>=1.0",
    "python-dotenv>=1.0.1",
    "httpx>=0.27.0",
    "mangum>=0.19.0",
]

PRUNE_TOP_LEVEL = {
    "boto3",
    "botocore",
    "s3transfer",
    "jmespath",
    "pip",
    "setuptools",
    "wheel",
}


def build_backend_deps_layer() -> Path:
    if BUILD_ROOT.exists():
        shutil.rmtree(BUILD_ROOT)
    PYTHON_DIR.mkdir(parents=True, exist_ok=True)

    cmd = [
        sys.executable,
        "-m",
        "pip",
        "install",
        "--platform",
        "manylinux2014_x86_64",
        "--implementation",
        "cp",
        "--python-version",
        "3.12",
        "--only-binary=:all:",
        "--upgrade",
        "--target",
        str(PYTHON_DIR),
        *LAMBDA_PACKAGES,
    ]
    print(f"[build_backend_layer] Installing Linux x86_64 cp312 wheels into {PYTHON_DIR} ...")
    proc = subprocess.run(cmd, check=False)
    if proc.returncode != 0:
        raise RuntimeError(f"pip install for Linux cp312 failed with exit code {proc.returncode}")

    # Prune packages already provided by Lambda runtime + __pycache__ / tests to stay lean
    for entry in list(PYTHON_DIR.iterdir()):
        base = entry.name.split("-")[0].lower()
        if base in PRUNE_TOP_LEVEL or entry.name.endswith(".dist-info") and base in PRUNE_TOP_LEVEL:
            if entry.is_dir():
                shutil.rmtree(entry, ignore_errors=True)
            else:
                entry.unlink(missing_ok=True)

    for cache_dir in list(PYTHON_DIR.rglob("__pycache__")):
        shutil.rmtree(cache_dir, ignore_errors=True)

    if OUT_ZIP.exists():
        OUT_ZIP.unlink()

    print(f"[build_backend_layer] Packing {OUT_ZIP} ...")
    with zipfile.ZipFile(OUT_ZIP, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for file_path in sorted(PYTHON_DIR.rglob("*")):
            if not file_path.is_file():
                continue
            rel_posix = file_path.relative_to(BUILD_ROOT).as_posix()
            info = zipfile.ZipInfo(rel_posix, date_time=(2026, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.create_system = 3  # UNIX
            mode = 0o100755 if file_path.suffix == ".so" else 0o100644
            info.external_attr = mode << 16
            zf.writestr(info, file_path.read_bytes())

    zip_mb = OUT_ZIP.stat().st_size / (1024 * 1024)
    print(f"[OK] Built Backend Deps Lambda Layer: {OUT_ZIP} ({zip_mb:.2f} MB)")
    return OUT_ZIP


if __name__ == "__main__":
    build_backend_deps_layer()
