import asyncio
import json
import logging

from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api", tags=["segment"])


class AddPointsRequest(BaseModel):
    frame_idx: int
    points: list[list[float]]
    labels: list[int]
    obj_id: int | None = None


class AddBoxRequest(BaseModel):
    frame_idx: int
    box: list[float]  # [x1, y1, x2, y2]
    obj_id: int | None = None


class PromptResponse(BaseModel):
    obj_id: int
    frame_idx: int


def _get_engine():
    from server import engine
    return engine


def _get_exporter():
    from server import exporter
    return exporter


@router.post("/add-points", response_model=PromptResponse)
async def add_points(req: AddPointsRequest):
    """Add click point prompts for an object on a specific frame."""
    engine = _get_engine()
    ex = _get_exporter()

    if engine.inference_state is None:
        raise HTTPException(status_code=400, detail="No video loaded. Call /load-video first.")

    if not req.points or len(req.points) != len(req.labels):
        raise HTTPException(status_code=400, detail="points and labels must have the same length")

    try:
        obj_id, mask = engine.add_points(
            frame_idx=req.frame_idx,
            points=req.points,
            labels=req.labels,
            obj_id=req.obj_id,
        )
        ex.store_mask(req.frame_idx, obj_id, mask)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

    return PromptResponse(obj_id=obj_id, frame_idx=req.frame_idx)


@router.post("/add-box", response_model=PromptResponse)
async def add_box(req: AddBoxRequest):
    """Add a bounding box prompt for an object on a specific frame."""
    engine = _get_engine()
    ex = _get_exporter()

    if engine.inference_state is None:
        raise HTTPException(status_code=400, detail="No video loaded. Call /load-video first.")

    if len(req.box) != 4:
        raise HTTPException(status_code=400, detail="box must have 4 values: [x1, y1, x2, y2]")

    try:
        obj_id, mask = engine.add_box(
            frame_idx=req.frame_idx,
            box=req.box,
            obj_id=req.obj_id,
        )
        ex.store_mask(req.frame_idx, obj_id, mask)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

    return PromptResponse(obj_id=obj_id, frame_idx=req.frame_idx)


@router.post("/segment")
async def run_segmentation():
    """
    Run SAM2 propagation across all frames.
    Returns a Server-Sent Events stream with progress updates.
    """
    engine = _get_engine()
    ex = _get_exporter()

    if engine.inference_state is None:
        raise HTTPException(status_code=400, detail="No video loaded")

    async def event_stream():
        try:
            ex.clear()
            loop = asyncio.get_event_loop()

            for frame_idx, masks_dict, progress in engine.propagate():
                for oid, mask in masks_dict.items():
                    ex.store_mask(frame_idx, oid, mask)

                data = json.dumps({
                    "frame_idx": frame_idx,
                    "progress": round(progress, 4),
                    "objects": list(masks_dict.keys()),
                })
                yield f"data: {data}\n\n"

                await asyncio.sleep(0)

            yield f"data: {json.dumps({'done': True, 'total_frames': ex.frame_count})}\n\n"

        except Exception as e:
            logger.exception("Segmentation error")
            yield f"data: {json.dumps({'error': str(e)})}\n\n"

    return StreamingResponse(event_stream(), media_type="text/event-stream")


@router.post("/clear-prompts")
async def clear_prompts():
    """Clear current interactive prompts while keeping loaded video/model state."""
    engine = _get_engine()
    ex = _get_exporter()

    if engine.inference_state is None:
        raise HTTPException(status_code=400, detail="No video loaded")

    try:
        engine.clear_prompts()
        ex.clear()
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

    return {"status": "ok"}
