import logging

from fastapi import APIRouter, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api", tags=["export"])


class ExportRequest(BaseModel):
    output_dir: str


class ExportResponse(BaseModel):
    frames_exported: int
    output_dir: str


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
    """Export all generated masks as a PNG image sequence."""
    ex = _get_exporter()
    if ex.frame_count == 0:
        raise HTTPException(status_code=400, detail="No masks generated. Run /segment first.")

    try:
        count = ex.export_all(req.output_dir)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Export failed: {e}")

    return ExportResponse(frames_exported=count, output_dir=req.output_dir)
