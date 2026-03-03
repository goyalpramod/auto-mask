import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from fastapi import HTTPException
from pydantic import BaseModel

from routers import video, segment, export
from services.sam2_engine import SAM2Engine, SAM2_MODELS, check_model_downloaded, download_model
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
        models[size] = {
            "model_id": model_id,
            "downloaded": check_model_downloaded(size),
        }
    return {"models": models}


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
