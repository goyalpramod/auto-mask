import logging
import shutil
import tempfile
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from fastapi import HTTPException
from pydantic import BaseModel

from routers import video, segment, export
from services.sam2_engine import (
    SAM2Engine,
    SAM2_MODELS,
    check_model_downloaded,
    clear_sam2_model_cache,
    download_model,
    get_hf_cache_dir,
    get_model_cache_path,
)
from services.mask_exporter import MaskExporter

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger(__name__)

app = FastAPI(
    title="Auto-Mask Backend",
    description="SAM2-powered video object segmentation server",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

engine = SAM2Engine()
exporter = MaskExporter()

app.include_router(video.router)
app.include_router(segment.router)
app.include_router(export.router)


class DownloadRequest(BaseModel):
    model_size: str = "small"


class CleanupCacheRequest(BaseModel):
    clear_temp_frames: bool = True
    clear_session: bool = True
    clear_model_cache: bool = False


@app.get("/api/status")
async def status():
    """Health check and engine status."""
    return {
        "status": "ok",
        "engine": engine.get_status(),
    }


@app.get("/api/models")
async def list_models():
    """List available models and their download status."""
    models = {}
    for size, model_id in SAM2_MODELS.items():
        cache_path = get_model_cache_path(size)
        models[size] = {
            "model_id": model_id,
            "downloaded": check_model_downloaded(size),
            "cache_path": cache_path,
        }
    return {"models": models}


@app.get("/api/cache-info")
async def cache_info():
    """Return cache paths and lightweight cache stats."""
    temp_root = Path(tempfile.gettempdir())
    frame_dirs = [
        str(p)
        for p in temp_root.glob("automask_frames_*")
        if p.is_dir()
    ]

    model_paths = {
        size: get_model_cache_path(size) for size in SAM2_MODELS.keys()
    }

    return {
        "hf_cache_dir": get_hf_cache_dir(),
        "model_paths": model_paths,
        "temp_frame_dirs_count": len(frame_dirs),
        "active_frames_dir": str(engine.frames_dir) if engine.frames_dir else None,
    }


@app.post("/api/download-model")
async def download_model_endpoint(req: DownloadRequest):
    """Download a model checkpoint if not already cached."""
    if req.model_size not in SAM2_MODELS:
        raise HTTPException(
            status_code=400,
            detail=f"Unknown model: {req.model_size}. Choose from: {list(SAM2_MODELS.keys())}",
        )

    already = check_model_downloaded(req.model_size)
    if already:
        return {"status": "already_downloaded", "model_size": req.model_size}

    try:
        path = download_model(req.model_size)
        return {"status": "downloaded", "model_size": req.model_size, "path": path}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Download failed: {e}")


@app.post("/api/cleanup-cache")
async def cleanup_cache(req: CleanupCacheRequest):
    """Clean temporary frame caches, session state, and optionally model cache."""
    removed_temp_dirs = 0
    if req.clear_temp_frames:
        temp_root = Path(tempfile.gettempdir())
        for p in temp_root.glob("automask_frames_*"):
            if not p.is_dir():
                continue
            try:
                shutil.rmtree(p, ignore_errors=True)
                removed_temp_dirs += 1
            except Exception:
                logger.warning("Failed to remove temp frames dir: %s", p, exc_info=True)

    if req.clear_session:
        engine.reset()
        exporter.clear()

    deleted_model_revisions = 0
    if req.clear_model_cache:
        deleted_model_revisions = clear_sam2_model_cache()
        # Force lazy reload on next request.
        engine.predictor = None

    return {
        "removed_temp_dirs": removed_temp_dirs,
        "session_cleared": req.clear_session,
        "deleted_model_revisions": deleted_model_revisions,
    }


def main():
    import uvicorn
    uvicorn.run(
        "server:app",
        host="127.0.0.1",
        port=42069,
        reload=False,
        log_level="info",
    )


if __name__ == "__main__":
    main()
