# Auto-Mask

AI-powered video object masking tool for DaVinci Resolve, using [SAM2 (Segment Anything Model 2)](https://github.com/facebookresearch/sam2). Inspired by [auto-subs](https://github.com/tmoroney/auto-subs).

Click or draw a bounding box on an object in the first frame, and Auto-Mask will track and generate a mask sequence for every frame in your video — ready to use as an alpha matte in DaVinci Resolve.

## Features

- **Point & box prompts** — click to include/exclude regions, or draw a bounding box
- **SAM2 video tracking** — automatic object segmentation across all frames
- **Mask preview** — overlay generated masks on frames with adjustable opacity
- **PNG export** — export mask sequences for use as alpha mattes
- **DaVinci Resolve integration** — Lua script to send clips and import masks directly
- **Apple Silicon support** — runs on MPS for fast inference on Mac

## Architecture

```
┌─────────────────────────┐      HTTP       ┌─────────────────────────┐
│   Tauri Desktop App     │ ──────────────> │   Python Backend        │
│   (React + TypeScript)  │                 │   (FastAPI + SAM2)      │
│                         │ <────────────── │                         │
│  - Frame canvas         │   frames/masks  │  - Frame extraction     │
│  - Click/bbox prompts   │                 │  - SAM2 segmentation    │
│  - Mask preview         │                 │  - PNG mask export      │
└─────────────────────────┘                 └─────────────────────────┘
         ▲                                           ▲
         │                                           │
         ▼                                           │
┌─────────────────────────┐      HTTP               │
│   DaVinci Resolve       │ ────────────────────────┘
│   (AutoMask.lua)        │
└─────────────────────────┘
```

## Prerequisites

- **macOS** (Apple Silicon recommended)
- **Python 3.10+**
- **Node.js 18+** and **Bun**
- **Rust** (for Tauri)
- **ffmpeg** (`brew install ffmpeg`)
- **uv** (Python package manager)

## Quick Start

### 1. Install dependencies

```bash
# Frontend
bun install

# Backend (creates virtual env automatically)
cd backend
uv sync
cd ..
```

### 2. Start the Python backend

```bash
cd backend
uv run python server.py
```

The backend runs at `http://127.0.0.1:42069`. You can verify with:

```bash
curl http://127.0.0.1:42069/api/status
```

### 3. Start the Tauri app

In a separate terminal:

```bash
bun run tauri dev
```

### 4. Usage

1. Click **Open Video** and select a video file
2. Choose a prompt tool from the sidebar:
   - **+ Point** — left-click to mark regions to include
   - **- Point** — left-click to mark regions to exclude
   - **Bounding Box** — click and drag to draw a box around the object
3. Click **Run Segmentation** — SAM2 tracks the object across all frames
4. Use the frame slider to preview masks
5. Click **Export Masks** to save the PNG mask sequence

## DaVinci Resolve Integration

### Install the Lua script

```bash
./resolve/install.sh
```

This symlinks `AutoMask.lua` into Resolve's scripts directory.

### Usage in Resolve

1. Start the Auto-Mask backend (`uv run python -m backend.server`)
2. Open DaVinci Resolve
3. Go to **Workspace > Scripts > AutoMask**
4. Select your clip source and click **Send to Auto-Mask App**
5. Use the desktop app to add prompts and segment
6. Export masks, then click **Import Masks** in the Resolve script

The imported mask sequence can be used as a matte in the Fusion page or the Color page's qualifier.

## Project Structure

```
auto-mask/
├── src/                    # React/TypeScript frontend
│   ├── App.tsx             # Main app
│   ├── components/         # UI components
│   └── hooks/              # Backend API client
├── src-tauri/              # Rust Tauri backend
│   ├── src/lib.rs          # Tauri commands
│   └── tauri.conf.json     # App config
├── backend/                # Python AI backend
│   ├── server.py           # FastAPI entry point
│   ├── routers/            # API endpoints
│   ├── services/           # SAM2 engine, frame extraction, mask export
│   └── pyproject.toml      # Python dependencies (uv)
├── resolve/                # DaVinci Resolve integration
│   ├── AutoMask.lua        # Resolve script
│   └── install.sh          # Installer
└── package.json            # JS dependencies (bun)
```

## API Endpoints

| Endpoint | Method | Description |
|---|---|---|
| `/api/status` | GET | Health check + engine status |
| `/api/models` | GET | List models and download status |
| `/api/download-model` | POST | Download a model checkpoint |
| `/api/load-video` | POST | Load video and extract frames |
| `/api/frames/{idx}` | GET | Get a specific frame (JPEG) |
| `/api/add-points` | POST | Add click point prompts |
| `/api/add-box` | POST | Add bounding box prompt |
| `/api/segment` | POST | Run segmentation (SSE stream) |
| `/api/masks/{idx}` | GET | Get mask for a frame (PNG) |
| `/api/export` | POST | Export all masks as PNG sequence |

## SAM2 Models

| Model | Speed | Quality | VRAM |
|---|---|---|---|
| `tiny` | Fastest | Good | ~1 GB |
| `small` | Fast | Better | ~2 GB |
| `base_plus` | Moderate | High | ~3 GB |
| `large` | Slow | Best | ~5 GB |

Select the model in the sidebar before loading a video.

## Building for Distribution

### Development build

```bash
# Terminal 1: Start the Python backend
cd backend
uv sync
uv run python server.py

# Terminal 2: Start the Tauri dev app
bun run tauri dev
```

### Production build

```bash
# 1. Build the Python backend as a standalone binary (optional, for bundling)
cd backend
uv run --group dev python build.py
# Output: dist/automask-backend-<target-triple>

# 2. Build the Tauri desktop app (.dmg on macOS)
cd ..
bun run tauri build
# Output: src-tauri/target/release/bundle/dmg/Auto-Mask_0.1.0_aarch64.dmg
```

The Tauri build produces:
- **macOS**: `.dmg` installer in `src-tauri/target/release/bundle/dmg/`
- The `.app` bundle in `src-tauri/target/release/bundle/macos/`

**Note**: For production distribution, you'll want to bundle the Python backend as a sidecar binary. Add the PyInstaller output to `src-tauri/binaries/` and update the `externalBin` array in `tauri.conf.json`. For development, just run the Python backend separately.

## License

GPL-3.0 — see [LICENSE](LICENSE).
