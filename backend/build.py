"""
PyInstaller build script for the auto-mask Python backend sidecar.
Produces a single executable that runs the FastAPI server.

Usage (from repo root):
    uv run python backend/build.py
"""

import platform
import subprocess
import sys


def main():
    target_triple = {
        ("Darwin", "arm64"): "aarch64-apple-darwin",
        ("Darwin", "x86_64"): "x86_64-apple-darwin",
        ("Linux", "x86_64"): "x86_64-unknown-linux-gnu",
        ("Windows", "AMD64"): "x86_64-pc-windows-msvc",
    }.get((platform.system(), platform.machine()))

    if target_triple is None:
        print(f"Unsupported platform: {platform.system()} {platform.machine()}")
        sys.exit(1)

    output_name = f"automask-backend-{target_triple}"

    cmd = [
        sys.executable, "-m", "PyInstaller",
        "--onefile",
        "--name", output_name,
        "--hidden-import", "sam2",
        "--hidden-import", "torch",
        "--hidden-import", "cv2",
        "--hidden-import", "uvicorn",
        "--hidden-import", "fastapi",
        "--collect-all", "sam2",
        "backend/server.py",
    ]

    print(f"Building sidecar binary: {output_name}")
    print(f"Command: {' '.join(cmd)}")
    subprocess.run(cmd, check=True)
    print(f"\nBuild complete. Binary at: dist/{output_name}")
    print(f"Copy to src-tauri/binaries/{output_name} for Tauri bundling.")


if __name__ == "__main__":
    main()
