#!/usr/bin/env python3
"""
VeloxCut AI v2 — FFmpeg Native 1080p60 MP4 Assembler & 480p Proxy Gate
Applies procedural .cube LUT via lut3d, sidechain ducking, -14 LUFS loudnorm,
CRF 16-18 H.264 (+faststart), and 320kbps AAC stereo audio.
"""
import subprocess
from pathlib import Path
from typing import Optional


def render_480p_proxy(
    source_video: Path,
    output_proxy: Path,
    lut_cube: Optional[Path] = None,
) -> Path:
    """Fast 480p proxy preview rendered for Reviewer 1 & 2 Checkpoint 2 gate."""
    vf_parts = ["scale=480:-2"]
    if lut_cube and lut_cube.exists():
        vf_parts.append(f"lut3d='{lut_cube.as_posix()}'")
    cmd = [
        "ffmpeg",
        "-y",
        "-i",
        str(source_video),
        "-vf",
        ",".join(vf_parts),
        "-r",
        "30",
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-crf",
        "28",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        "-an",
        str(output_proxy),
    ]
    subprocess.run(cmd, check=True)
    return output_proxy


def assemble_final_1080p60(
    source_video: Path,
    output_mp4: Path,
    bgm_audio: Optional[Path] = None,
    sfx_audio: Optional[Path] = None,
    lut_cube: Optional[Path] = None,
    width: int = 1080,
    height: int = 1920,
    fps: int = 60,
    crf: int = 17,
) -> Path:
    """High-bitrate final native MP4 encode preserving original clarity."""
    safe_crf = max(16, min(18, crf))
    vf_parts = [f"scale={width}:{height}:force_original_aspect_ratio=increase", f"crop={width}:{height}"]
    if lut_cube and lut_cube.exists():
        vf_parts.append(f"lut3d='{lut_cube.as_posix()}'")

    cmd = ["ffmpeg", "-y", "-i", str(source_video)]
    inputs = 1
    bgm_idx = None
    sfx_idx = None
    if bgm_audio and bgm_audio.exists():
        cmd += ["-i", str(bgm_audio)]
        bgm_idx = inputs
        inputs += 1
    if sfx_audio and sfx_audio.exists():
        cmd += ["-i", str(sfx_audio)]
        sfx_idx = inputs
        inputs += 1

    cmd += ["-vf", ",".join(vf_parts), "-r", str(fps)]

    if bgm_idx is not None and sfx_idx is not None:
        fc = (
            f"[{bgm_idx}:a]volume=0.88[bgm];"
            f"[{sfx_idx}:a]volume=1.0[sfx];"
            f"[bgm][sfx]sidechaincompress=threshold=0.05:ratio=6:attack=10:release=180[ducked];"
            f"[ducked][sfx]amix=inputs=2:duration=first,loudnorm=I=-14:TP=-1.0:LRA=11[aout]"
        )
        cmd += ["-filter_complex", fc, "-map", "0:v", "-map", "[aout]"]
    elif bgm_idx is not None:
        cmd += [
            "-map", "0:v",
            "-map", f"{bgm_idx}:a",
            "-af", "loudnorm=I=-14:TP=-1.0:LRA=11",
        ]
    else:
        cmd += ["-map", "0:v", "-map", "0:a?"]

    cmd += [
        "-c:v", "libx264",
        "-preset", "medium",
        "-crf", str(safe_crf),
        "-pix_fmt", "yuv420p",
        "-movflags", "+faststart",
        "-c:a", "aac",
        "-b:a", "320k",
        "-ar", "48000",
        "-ac", "2",
        "-shortest",
        str(output_mp4),
    ]
    subprocess.run(cmd, check=True)
    return output_mp4
