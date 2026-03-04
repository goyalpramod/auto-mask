import logging
import os
from pathlib import Path
from typing import Generator

import numpy as np
import torch

logger = logging.getLogger(__name__)

os.environ.setdefault("PYTORCH_MPS_HIGH_WATERMARK_RATIO", "0.0")
os.environ.setdefault("PYTORCH_ENABLE_MPS_FALLBACK", "1")

SAM2_MODELS = {
    "tiny": "facebook/sam2.1-hiera-tiny",
    "small": "facebook/sam2.1-hiera-small",
    "base_plus": "facebook/sam2.1-hiera-base-plus",
    "large": "facebook/sam2.1-hiera-large",
}


def _get_device() -> str:
    if torch.cuda.is_available():
        return "cuda"
    if hasattr(torch.backends, "mps") and torch.backends.mps.is_available():
        return "mps"
    return "cpu"


def check_model_downloaded(model_size: str) -> bool:
    """Check if a model's checkpoint is already cached locally."""
    model_id = SAM2_MODELS.get(model_size)
    if model_id is None:
        return False
    try:
        from sam2.build_sam import HF_MODEL_ID_TO_FILENAMES
        from huggingface_hub import try_to_load_from_cache

        _, checkpoint_name = HF_MODEL_ID_TO_FILENAMES[model_id]
        result = try_to_load_from_cache(repo_id=model_id, filename=checkpoint_name)
        return result is not None and isinstance(result, str)
    except Exception:
        return False


def download_model(model_size: str) -> str:
    """Download a model checkpoint. Returns the local path."""
    model_id = SAM2_MODELS.get(model_size)
    if model_id is None:
        raise ValueError(
            f"Unknown model: {model_size}. Choose from: {list(SAM2_MODELS.keys())}"
        )

    from sam2.build_sam import HF_MODEL_ID_TO_FILENAMES
    from huggingface_hub import hf_hub_download

    _, checkpoint_name = HF_MODEL_ID_TO_FILENAMES[model_id]
    logger.info("Downloading SAM2 checkpoint '%s'...", model_id)
    path = hf_hub_download(repo_id=model_id, filename=checkpoint_name)
    logger.info("Downloaded to: %s", path)
    return path


class SAM2Engine:
    """Wrapper around SAM2VideoPredictor for video object segmentation."""

    def __init__(self, model_size: str = "small"):
        self.device = _get_device()
        self.model_size = model_size
        self.predictor = None
        self.inference_state = None
        self.frames_dir: Path | None = None
        self.frame_count: int = 0
        self._next_obj_id = 1
        self._prompts: list[dict] = []

    def _autocast_dtype(self) -> torch.dtype:
        if self.device == "cuda":
            return torch.bfloat16
        return torch.float16

    def load_model(self):
        """Load the SAM2 video predictor, downloading the checkpoint if needed."""
        if self.predictor is not None:
            return

        model_id = SAM2_MODELS.get(self.model_size)
        if model_id is None:
            raise ValueError(
                f"Unknown model size: {self.model_size}. "
                f"Choose from: {list(SAM2_MODELS.keys())}"
            )

        from sam2.build_sam import build_sam2_video_predictor_hf

        for device in (self.device, "cpu"):
            try:
                logger.info(
                    "Loading SAM2 model '%s' on %s (dtype=%s)...",
                    self.model_size, device, self._autocast_dtype(),
                )
                self.predictor = build_sam2_video_predictor_hf(
                    model_id,
                    device=torch.device(device),
                )
                self.device = device
                logger.info("SAM2 model loaded successfully on %s.", device)
                return
            except Exception:
                if device == "cpu":
                    raise
                logger.warning(
                    "Failed to load model on %s, falling back to cpu.", device,
                    exc_info=True,
                )

    def init_video(self, frames_dir: str) -> int:
        """
        Initialize SAM2 video state from a directory of JPEG frames.
        Returns the number of frames.
        """
        self.load_model()
        self.frames_dir = Path(frames_dir)

        frame_files = sorted(self.frames_dir.glob("*.jpg"))
        self.frame_count = len(frame_files)
        if self.frame_count == 0:
            raise ValueError(f"No JPEG frames found in {frames_dir}")

        offload = self.device != "cuda"
        logger.info(
            "Initializing video state with %d frames (offload=%s)...",
            self.frame_count, offload,
        )

        with torch.autocast(self.device, dtype=self._autocast_dtype()):
            self.inference_state = self.predictor.init_state(
                video_path=str(self.frames_dir),
                offload_video_to_cpu=offload,
                offload_state_to_cpu=offload,
            )
        self._next_obj_id = 1
        self._prompts = []

        logger.info("Video state initialized.")
        return self.frame_count

    def add_points(
        self,
        frame_idx: int,
        points: list[list[float]],
        labels: list[int],
        obj_id: int | None = None,
    ) -> tuple[int, np.ndarray]:
        """
        Add click point prompts for an object on a specific frame.
        Returns (obj_id, mask_for_prompted_frame).
        """
        if self.inference_state is None:
            raise RuntimeError("Call init_video() first")

        if obj_id is None:
            obj_id = self._next_obj_id
            self._next_obj_id += 1

        pts = np.array(points, dtype=np.float32)
        lbls = np.array(labels, dtype=np.int32)

        with torch.autocast(self.device, dtype=self._autocast_dtype()):
            _, _, out_masks = self.predictor.add_new_points_or_box(
                inference_state=self.inference_state,
                frame_idx=frame_idx,
                obj_id=obj_id,
                points=pts,
                labels=lbls,
            )

        mask = (out_masks[0, 0] > 0.0).cpu().numpy().astype(np.uint8) * 255
        self._prompts.append({
            "type": "points",
            "frame_idx": frame_idx,
            "obj_id": obj_id,
            "points": points,
            "labels": labels,
        })

        return obj_id, mask

    def add_box(
        self,
        frame_idx: int,
        box: list[float],
        obj_id: int | None = None,
    ) -> tuple[int, np.ndarray]:
        """
        Add a bounding box prompt for an object on a specific frame.
        box: [x1, y1, x2, y2] in pixel coordinates.
        Returns (obj_id, mask_for_prompted_frame).
        """
        if self.inference_state is None:
            raise RuntimeError("Call init_video() first")

        if obj_id is None:
            obj_id = self._next_obj_id
            self._next_obj_id += 1

        box_arr = np.array(box, dtype=np.float32)

        with torch.autocast(self.device, dtype=self._autocast_dtype()):
            _, _, out_masks = self.predictor.add_new_points_or_box(
                inference_state=self.inference_state,
                frame_idx=frame_idx,
                obj_id=obj_id,
                box=box_arr,
            )

        mask = (out_masks[0, 0] > 0.0).cpu().numpy().astype(np.uint8) * 255
        self._prompts.append({
            "type": "box",
            "frame_idx": frame_idx,
            "obj_id": obj_id,
            "box": box,
        })

        return obj_id, mask

    def propagate(self) -> Generator[tuple[int, dict[int, np.ndarray], float], None, None]:
        """
        Propagate segmentation across all video frames.
        Yields (frame_idx, {obj_id: mask_array}, progress_fraction) for each frame.
        """
        if self.inference_state is None:
            raise RuntimeError("Call init_video() first")

        logger.info("Starting propagation across %d frames...", self.frame_count)

        with torch.autocast(self.device, dtype=self._autocast_dtype()):
            for frame_idx, obj_ids, out_masks in self.predictor.propagate_in_video(
                self.inference_state
            ):
                masks_dict = {}
                for i, oid in enumerate(obj_ids):
                    mask = (out_masks[i, 0] > 0.0).cpu().numpy().astype(np.uint8) * 255
                    masks_dict[int(oid)] = mask

                progress = (frame_idx + 1) / self.frame_count
                yield frame_idx, masks_dict, progress

        logger.info("Propagation complete.")

    def reset(self):
        """Reset the current video session."""
        if self.predictor is not None and self.inference_state is not None:
            self.predictor.reset_state(self.inference_state)
        self.inference_state = None
        self.frames_dir = None
        self.frame_count = 0
        self._next_obj_id = 1
        self._prompts = []

    def get_status(self) -> dict:
        return {
            "model_loaded": self.predictor is not None,
            "model_size": self.model_size,
            "device": self.device,
            "video_loaded": self.inference_state is not None,
            "frame_count": self.frame_count,
            "prompts": len(self._prompts),
        }
