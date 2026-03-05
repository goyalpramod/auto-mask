import subprocess
import shutil
import tempfile
from pathlib import Path


class FrameExtractor:
    """Extracts frames from video files using ffmpeg."""

    def __init__(self):
        self._verify_ffmpeg()

    def _verify_ffmpeg(self):
        if not shutil.which("ffmpeg"):
            raise RuntimeError(
                "ffmpeg not found. Install it with: brew install ffmpeg"
            )

    def extract_frames(
        self,
        video_path: str,
        output_dir: str | None = None,
        max_long_edge: int = 1024,
    ) -> Path:
        """
        Extract all frames from a video as sequential JPEG files.
        SAM2 requires frames as numbered JPEG files in a directory.

        Frames are downscaled so the longest edge is at most `max_long_edge`
        pixels. This is critical for keeping SAM2 memory usage reasonable on
        MPS / limited-VRAM GPUs.  Set to 0 to disable downscaling.

        Returns the output directory path.
        """
        video = Path(video_path)
        if not video.exists():
            raise FileNotFoundError(f"Video not found: {video_path}")

        if output_dir is None:
            output_dir = tempfile.mkdtemp(prefix="automask_frames_")
        frames_dir = Path(output_dir)
        frames_dir.mkdir(parents=True, exist_ok=True)

        output_pattern = str(frames_dir / "%05d.jpg")

        vf_filters: list[str] = []
        if max_long_edge > 0:
            scale = (
                f"scale='if(gt(iw,ih),min({max_long_edge},iw),-2)'"
                f":'if(gt(ih,iw),min({max_long_edge},ih),-2)'"
            )
            vf_filters.append(scale)

        cmd = [
            "ffmpeg",
            "-i", str(video),
            "-q:v", "2",
            "-start_number", "0",
        ]
        if vf_filters:
            cmd += ["-vf", ",".join(vf_filters)]
        cmd += [output_pattern, "-y"]

        result = subprocess.run(
            cmd, capture_output=True, text=True, timeout=600
        )
        if result.returncode != 0:
            raise RuntimeError(f"ffmpeg failed: {result.stderr[:500]}")

        return frames_dir

    def get_video_info(self, video_path: str) -> dict:
        """Get video metadata (fps, duration, resolution) via ffprobe."""
        cmd = [
            "ffprobe",
            "-v", "quiet",
            "-print_format", "json",
            "-show_streams",
            "-show_format",
            str(video_path),
        ]
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
        if result.returncode != 0:
            raise RuntimeError(f"ffprobe failed: {result.stderr[:500]}")

        import json
        probe = json.loads(result.stdout)

        video_stream = next(
            (s for s in probe.get("streams", []) if s["codec_type"] == "video"),
            None,
        )
        if video_stream is None:
            raise ValueError("No video stream found")

        fps_parts = video_stream.get("r_frame_rate", "30/1").split("/")
        fps = float(fps_parts[0]) / float(fps_parts[1]) if len(fps_parts) == 2 else 30.0

        return {
            "width": int(video_stream["width"]),
            "height": int(video_stream["height"]),
            "fps": round(fps, 3),
            "duration": float(probe.get("format", {}).get("duration", 0)),
            "frame_count": int(video_stream.get("nb_frames", 0)),
        }
