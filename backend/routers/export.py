import logging
from typing import Literal

from fastapi import APIRouter, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api", tags=["export"])


class ExportRequest(BaseModel):
    output_dir: str | None = None
    format: Literal["png_sequence", "video"] = "png_sequence"
    output_path: str | None = None
    fps: float = 30.0


class ExportResponse(BaseModel):
    frames_exported: int
    format: Literal["png_sequence", "video"]
    output_dir: str | None = None
    output_path: str | None = None


def _get_exporter():
    from server import exporter
    return exporter


@router.get("/masks/{idx}")
async def get_mask(idx: int):
    """Return the generated mask for a specific frame as PNG."""
    ex = _get_exporter()
    png_data = ex.get_composite_mask_png(idx)
    if png_data is None:
        raise HTTPException(status_code=404, detail=f"No mask for frame {idx}")
    return Response(content=png_data, media_type="image/png")


@router.post("/export", response_model=ExportResponse)
async def export_masks(req: ExportRequest):
    """Export all generated masks as a PNG sequence or a single video file."""
    ex = _get_exporter()
    if ex.frame_count == 0:
        raise HTTPException(status_code=400, detail="No masks generated. Run /segment first.")

    try:
        if req.format == "video":
            if not req.output_path:
                raise HTTPException(
                    status_code=400,
                    detail="output_path is required when format='video'.",
                )
            count = ex.export_video(req.output_path, req.fps)
            return ExportResponse(
                frames_exported=count,
                format="video",
                output_path=req.output_path,
            )

        if not req.output_dir:
            raise HTTPException(
                status_code=400,
                detail="output_dir is required when format='png_sequence'.",
            )
        count = ex.export_all(req.output_dir)
        return ExportResponse(
            frames_exported=count,
            format="png_sequence",
            output_dir=req.output_dir,
        )
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Export failed: {e}")
