import logging
import shutil
import subprocess
import tempfile
from pathlib import Path

import cv2
import numpy as np

logger = logging.getLogger(__name__)


class MaskExporter:
    """Exports binary masks as PNG image sequences."""

    def __init__(self):
        self._masks: dict[int, dict[int, np.ndarray]] = {}

    def store_mask(self, frame_idx: int, obj_id: int, mask: np.ndarray):
        """Store a mask in memory for later export or retrieval."""
        if frame_idx not in self._masks:
            self._masks[frame_idx] = {}
        self._masks[frame_idx][obj_id] = mask

    def get_mask(self, frame_idx: int, obj_id: int | None = None) -> np.ndarray | None:
        """
        Retrieve a stored mask. If obj_id is None, returns a combined mask
        of all objects for that frame.
        """
        frame_masks = self._masks.get(frame_idx)
        if frame_masks is None:
            return None

        if obj_id is not None:
            return frame_masks.get(obj_id)

        combined = None
        for mask in frame_masks.values():
            if combined is None:
                combined = mask.copy()
            else:
                combined = np.maximum(combined, mask)
        return combined

    def get_composite_mask_png(self, frame_idx: int) -> bytes | None:
        """Return the combined mask for a frame as PNG bytes."""
        mask = self.get_mask(frame_idx)
        if mask is None:
            return None
        _, png_data = cv2.imencode(".png", mask)
        return png_data.tobytes()

    def export_all(self, output_dir: str) -> int:
        """
        Export all stored masks as a PNG image sequence.
        Each frame gets one PNG with all objects combined.
        Returns the number of frames exported.
        """
        out_path = Path(output_dir)
        out_path.mkdir(parents=True, exist_ok=True)

        count = 0
        for frame_idx in sorted(self._masks.keys()):
            mask = self.get_mask(frame_idx)
            if mask is None:
                continue

            filename = out_path / f"{frame_idx:05d}.png"
            cv2.imwrite(str(filename), mask)
            count += 1

        logger.info("Exported %d mask frames to %s", count, output_dir)
        return count

    def export_video(self, output_path: str, fps: float = 30.0) -> int:
        """
        Export stored masks as a single video file.
        The output is encoded as a MOV with PNG-in-QuickTime codec for
        lossless grayscale mask quality.
        Returns the number of frames exported.
        """
        if fps <= 0:
            raise ValueError("fps must be > 0")
        if not shutil.which("ffmpeg"):
            raise RuntimeError("ffmpeg not found. Install it with: brew install ffmpeg")

        out_path = Path(output_path)
        out_path.parent.mkdir(parents=True, exist_ok=True)

        with tempfile.TemporaryDirectory(prefix="automask_masks_") as tmp_dir:
            count = self.export_all(tmp_dir)
            if count == 0:
                raise ValueError("No masks available to export")

            input_pattern = str(Path(tmp_dir) / "%05d.png")
            cmd = [
                "ffmpeg",
                "-framerate", f"{fps:.6g}",
                "-i", input_pattern,
                "-c:v", "png",
                "-y",
                str(out_path),
            ]
            result = subprocess.run(
                cmd, capture_output=True, text=True, timeout=600
            )
            if result.returncode != 0:
                raise RuntimeError(f"ffmpeg video export failed: {result.stderr[:500]}")

        logger.info("Exported %d mask frames to video %s", count, output_path)
        return count

    def clear(self):
        """Clear all stored masks."""
        self._masks.clear()

    @property
    def frame_count(self) -> int:
        return len(self._masks)

    @property
    def stored_frames(self) -> list[int]:
        return sorted(self._masks.keys())
