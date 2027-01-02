"""Audio beat & RMS energy analyzer using librosa with zero-ML ffmpeg+numpy fallback."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path
from typing import Any

import numpy as np


def _frame_snap_us(time_ms: int, fps: int) -> int:
    frame = round((time_ms / 1000.0) * fps)
    return int(round(frame * (1_000_000.0 / fps)))


def _analyze_with_librosa(audio_path: str, fps: int) -> dict[str, Any]:
    import librosa  # type: ignore

    y, sr = librosa.load(audio_path, mono=True)
    tempo, beat_frames = librosa.beat.beat_track(y=y, sr=sr)
    # Safe scalar unwrap required by librosa >= 0.10
    bpm = float(np.atleast_1d(tempo)[0])
    beat_times = librosa.frames_to_time(beat_frames, sr=sr)
    rms = librosa.feature.rms(y=y)[0]
    rms_norm = rms / (float(np.max(rms)) + 1e-6)
    p75 = float(np.percentile(rms_norm, 75)) if rms_norm.size else 0.75

    beats: list[dict[str, Any]] = []
    for idx, bt in enumerate(beat_times):
        time_ms = int(round(float(bt) * 1000.0))
        frame_idx = min(int(beat_frames[idx]), max(0, len(rms_norm) - 1)) if len(rms_norm) else 0
        energy = float(rms_norm[frame_idx]) if len(rms_norm) else 0.5
        prev_e = float(rms_norm[max(0, frame_idx - 1)]) if len(rms_norm) else energy
        next_e = float(rms_norm[min(len(rms_norm) - 1, frame_idx + 1)]) if len(rms_norm) else energy
        is_peak = energy >= p75 and energy >= prev_e and energy >= next_e
        beats.append(
            {
                "frame": int(round((time_ms / 1000.0) * fps)),
                "timeMs": time_ms,
                "timeUs": _frame_snap_us(time_ms, fps),
                "isDownbeat": idx % 4 == 0,
                "rmsEnergy": round(max(0.0, min(1.0, energy)), 3),
                "isDropPeak": bool(is_peak),
            }
        )
    return {"bpm": round(bpm, 2), "beats": beats}


def _analyze_with_ffmpeg_numpy(audio_path: str, fps: int) -> dict[str, Any]:
    sr = 22050
    cmd = [
        "ffmpeg",
        "-i",
        audio_path,
        "-ac",
        "1",
        "-ar",
        str(sr),
        "-f",
        "f32le",
        "pipe:1",
    ]
    proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, check=True)
    samples = np.frombuffer(proc.stdout, dtype=np.float32)
    if samples.size == 0:
        return {"bpm": 120.0, "beats": []}

    hop = 512
    frame_count = len(samples) // hop
    frames = samples[: frame_count * hop].reshape((frame_count, hop))
    energy = np.sqrt(np.mean(frames**2, axis=1) + 1e-12)
    flux = np.maximum(0.0, np.diff(energy, prepend=energy[0]))
    norm_e = energy / (float(np.max(energy)) + 1e-6)
    p75 = float(np.percentile(norm_e, 75))

    # Peak pick with minimum 0.32s spacing
    min_gap = int((0.32 * sr) / hop)
    threshold = float(np.mean(flux) + 0.9 * np.std(flux))
    peaks: list[int] = []
    for i in range(1, len(flux) - 1):
        if flux[i] > threshold and flux[i] >= flux[i - 1] and flux[i] >= flux[i + 1]:
            if not peaks or (i - peaks[-1]) >= min_gap:
                peaks.append(i)

    if len(peaks) >= 2:
        intervals_sec = np.diff(peaks) * (hop / sr)
        bpm = float(np.clip(60.0 / np.median(intervals_sec), 60.0, 200.0))
    else:
        bpm = 120.0

    beats = []
    for idx, p in enumerate(peaks):
        time_ms = int(round((p * hop / sr) * 1000.0))
        e_val = float(norm_e[p])
        beats.append(
            {
                "frame": int(round((time_ms / 1000.0) * fps)),
                "timeMs": time_ms,
                "timeUs": _frame_snap_us(time_ms, fps),
                "isDownbeat": idx % 4 == 0,
                "rmsEnergy": round(max(0.0, min(1.0, e_val)), 3),
                "isDropPeak": bool(e_val >= p75),
            }
        )
    return {"bpm": round(bpm, 2), "beats": beats}


def analyze_audio_beats(audio_path: str, fps: int = 60, out_json: str | None = None) -> dict[str, Any]:
    try:
        result = _analyze_with_librosa(audio_path, fps)
    except Exception:
        result = _analyze_with_ffmpeg_numpy(audio_path, fps)

    if out_json:
        Path(out_json).write_text(json.dumps(result, indent=2), encoding="utf-8")
    return result
