"""Build Linux x86_64 `imageio-ffmpeg` AWS Lambda Layer zip on Drive E:.

Repacks `.tools/lambda_layers/whl/imageio_ffmpeg-*manylinux*.whl` under the
`python/` prefix required by AWS Lambda Python runtimes and stamps POSIX `0755`
execute permissions onto the embedded static `ffmpeg-linux*` binary.
"""

from __future__ import annotations

import zipfile
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
LAYERS_DIR = REPO_ROOT / ".tools" / "lambda_layers"
WHL_DIR = LAYERS_DIR / "whl"
OUT_ZIP = LAYERS_DIR / "ffmpeg_linux_x64.zip"


def build_ffmpeg_layer_zip() -> Path:
    wheels = sorted(WHL_DIR.glob("imageio_ffmpeg-*manylinux*x86_64*.whl"))
    if not wheels:
        raise FileNotFoundError(
            f"No manylinux x86_64 imageio_ffmpeg wheel found in {WHL_DIR}. "
            "Run pip download --platform manylinux2014_x86_64 --only-binary=:all: imageio-ffmpeg"
        )
    wheel_path = wheels[-1]
    LAYERS_DIR.mkdir(parents=True, exist_ok=True)

    with zipfile.ZipFile(wheel_path, "r") as zin, zipfile.ZipFile(
        OUT_ZIP, "w", compression=zipfile.ZIP_DEFLATED
    ) as zout:
        for item in zin.infolist():
            data = zin.read(item.filename)
            new_info = zipfile.ZipInfo(filename=f"python/{item.filename}")
            new_info.date_time = (2026, 1, 1, 0, 0, 0)
            new_info.compress_type = zipfile.ZIP_DEFLATED
            is_bin = "binaries/ffmpeg" in item.filename
            mode = 0o100755 if is_bin else 0o100644
            new_info.create_system = 3  # UNIX
            new_info.external_attr = mode << 16
            zout.writestr(new_info, data)

    size_mb = OUT_ZIP.stat().st_size / (1024 * 1024)
    print(f"[OK] Built Lambda Layer {OUT_ZIP} ({size_mb:.2f} MB) from {wheel_path.name}")
    return OUT_ZIP


if __name__ == "__main__":
    build_ffmpeg_layer_zip()
