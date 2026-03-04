import logging
from pathlib import Path

import cv2
from fastapi import APIRouter, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel

from services.frame_extractor import FrameExtractor
from services.sam2_engine import SAM2Engine

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api", tags=["video"])

_extractor = FrameExtractor()


class LoadVideoRequest(BaseModel):
    video_path: str
    model_size: str = "small"
    max_long_edge: int = 1024


class LoadVideoResponse(BaseModel):
    frame_count: int
    width: int
    height: int
    fps: float
    duration: float
    frames_dir: str


def _get_engine() -> SAM2Engine:
    """Access the shared engine instance from app state (set during startup)."""
    from server import engine
    return engine


@router.post("/load-video", response_model=LoadVideoResponse)
async def load_video(req: LoadVideoRequest):
    """Extract frames from a video and initialize SAM2 video state."""
    video_path = Path(req.video_path)
    if not video_path.exists():
        raise HTTPException(status_code=404, detail=f"Video not found: {req.video_path}")

    try:
        info = _extractor.get_video_info(str(video_path))
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Cannot read video: {e}")

    engine = _get_engine()

    if engine.model_size != req.model_size:
        engine.reset()
        engine.model_size = req.model_size
        engine.predictor = None
    else:
        engine.reset()

    try:
        frames_dir = _extractor.extract_frames(
            str(video_path), max_long_edge=req.max_long_edge,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Frame extraction failed: {e}")

    try:
        frame_count = engine.init_video(str(frames_dir))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"SAM2 init failed: {e}")

    return LoadVideoResponse(
        frame_count=frame_count,
        width=info["width"],
        height=info["height"],
        fps=info["fps"],
        duration=info["duration"],
        frames_dir=str(frames_dir),
    )


@router.get("/frames/{idx}")
async def get_frame(idx: int):
    """Return a specific frame as a JPEG image."""
    engine = _get_engine()
    if engine.frames_dir is None:
        raise HTTPException(status_code=400, detail="No video loaded")

    frame_path = engine.frames_dir / f"{idx:05d}.jpg"
    if not frame_path.exists():
        raise HTTPException(status_code=404, detail=f"Frame {idx} not found")

    img = cv2.imread(str(frame_path))
    if img is None:
        raise HTTPException(status_code=500, detail="Failed to read frame")

    _, jpg_data = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 90])
    return Response(content=jpg_data.tobytes(), media_type="image/jpeg")
