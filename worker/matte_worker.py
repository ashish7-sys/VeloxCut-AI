"""Depth segmentation & grayscale alpha matte generator for Text-Behind-Subject compositing."""

from __future__ import annotations

import shutil
import subprocess
import tempfile
from pathlib import Path


def generate_alpha_matte_video(
    input_video_path: str,
    output_matte_path: str,
    fps: int = 60,
    model_name: str = "u2netp",
) -> str:
    """Extracts video frames, runs rembg alpha matting, and encodes grayscale matte mp4."""
    from PIL import Image  # type: ignore
    from rembg import new_session, remove  # type: ignore

    session = new_session(model_name)
    tmp_dir = Path(tempfile.mkdtemp(prefix="velox_matte_"))
    try:
        src_dir = tmp_dir / "src"
        out_dir = tmp_dir / "matte"
        src_dir.mkdir(parents=True, exist_ok=True)
        out_dir.mkdir(parents=True, exist_ok=True)

        subprocess.run(
            ["ffmpeg", "-y", "-i", input_video_path, "-vf", f"fps={fps}", str(src_dir / "frame_%05d.png")],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )

        frame_files = sorted(src_dir.glob("frame_*.png"))
        for fpath in frame_files:
            with Image.open(fpath) as img:
                cutout = remove(img, session=session, only_mask=True)
                cutout.convert("L").save(out_dir / fpath.name)

        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-framerate",
                str(fps),
                "-i",
                str(out_dir / "frame_%05d.png"),
                "-c:v",
                "libx264",
                "-pix_fmt",
                "yuv420p",
                "-crf",
                "18",
                output_matte_path,
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        return output_matte_path
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)
