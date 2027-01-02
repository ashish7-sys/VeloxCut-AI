#!/usr/bin/env python3
"""
VeloxCut AI v2 — Programmatic Royalty-Free SFX Starter Pack Synthesizer
Generates clean copyright-free Sub Bass Drops, 808 Impacts, Cinematic Risers,
Reverse Swells, Fast Whooshes, and Glitch Ticks using numpy/scipy.
"""
from pathlib import Path
import wave
import numpy as np

SAMPLE_RATE = 48000


def _write_wav(path: Path, samples: np.ndarray) -> None:
    clipped = np.clip(samples, -1.0, 1.0)
    pcm16 = (clipped * 32767.0).astype(np.int16)
    stereo = np.column_stack([pcm16, pcm16]).ravel()
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SAMPLE_RATE)
        wf.writeframes(stereo.tobytes())


def synth_sub_drop(duration_s: float = 1.4, f_start: float = 140.0, f_end: float = 34.0) -> np.ndarray:
    t = np.linspace(0, duration_s, int(SAMPLE_RATE * duration_s), endpoint=False)
    freqs = f_start * (f_end / f_start) ** (t / duration_s)
    phase = 2.0 * np.pi * np.cumsum(freqs) / SAMPLE_RATE
    env = np.exp(-2.8 * t / duration_s) * np.minimum(1.0, t / 0.008)
    return 0.9 * np.sin(phase) * env


def synth_808_impact(duration_s: float = 0.9) -> np.ndarray:
    t = np.linspace(0, duration_s, int(SAMPLE_RATE * duration_s), endpoint=False)
    freqs = 180.0 * (46.0 / 180.0) ** np.minimum(1.0, t / 0.22)
    phase = 2.0 * np.pi * np.cumsum(freqs) / SAMPLE_RATE
    sub = np.tanh(1.8 * np.sin(phase)) * np.exp(-3.6 * t / duration_s)
    click = np.random.default_rng(42).normal(0, 1, t.size) * np.exp(-160.0 * t)
    return np.clip(0.78 * sub + 0.25 * click, -1.0, 1.0)


def synth_cinematic_riser(duration_s: float = 2.2) -> np.ndarray:
    rng = np.random.default_rng(7)
    n = int(SAMPLE_RATE * duration_s)
    t = np.linspace(0, duration_s, n, endpoint=False)
    noise = rng.normal(0, 0.35, n)
    freq = 180.0 * (12.0 ** (t / duration_s))
    tone = 0.4 * np.sin(2.0 * np.pi * np.cumsum(freq) / SAMPLE_RATE)
    env = (t / duration_s) ** 2.1
    return (noise + tone) * env * 0.85


def synth_reverse_swell(duration_s: float = 1.2, base_hz: float = 220.0) -> np.ndarray:
    t = np.linspace(0, duration_s, int(SAMPLE_RATE * duration_s), endpoint=False)
    chord = (
        np.sin(2.0 * np.pi * base_hz * t)
        + 0.6 * np.sin(2.0 * np.pi * base_hz * 1.5 * t)
        + 0.4 * np.sin(2.0 * np.pi * base_hz * 2.0 * t)
    ) / 2.0
    env = np.exp(-4.5 * (1.0 - t / duration_s))
    fade_end = np.minimum(1.0, (duration_s - t) / 0.008)
    return 0.85 * chord * env * fade_end


def synth_fast_whoosh(duration_s: float = 0.42) -> np.ndarray:
    rng = np.random.default_rng(19)
    n = int(SAMPLE_RATE * duration_s)
    t = np.linspace(0, duration_s, n, endpoint=False)
    noise = rng.normal(0, 1.0, n)
    bell = np.sin(np.pi * t / duration_s) ** 2
    kernel_size = 18
    smooth = np.convolve(noise, np.ones(kernel_size) / kernel_size, mode="same")
    return 0.82 * smooth * bell


def synth_glitch_tick(duration_s: float = 0.18) -> np.ndarray:
    t = np.linspace(0, duration_s, int(SAMPLE_RATE * duration_s), endpoint=False)
    carrier = np.sign(np.sin(2.0 * np.pi * 2400.0 * t))
    mod = (np.sin(2.0 * np.pi * 64.0 * t) > 0).astype(float)
    env = np.exp(-16.0 * t)
    return 0.6 * carrier * mod * env


def generate_starter_pack(out_dir: Path) -> list[str]:
    pack = {
        "sfx_sub_drop.wav": synth_sub_drop(),
        "sfx_808_impact.wav": synth_808_impact(),
        "sfx_cinematic_riser.wav": synth_cinematic_riser(),
        "sfx_reverse_swell.wav": synth_reverse_swell(),
        "sfx_fast_whoosh.wav": synth_fast_whoosh(),
        "sfx_glitch_tick.wav": synth_glitch_tick(),
    }
    paths = []
    for name, audio in pack.items():
        target = out_dir / name
        _write_wav(target, audio)
        paths.append(str(target))
    return paths


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description="Generate VeloxCut Pro royalty-free SFX pack")
    parser.add_argument("--out-dir", default="./assets/sfx_pack")
    args = parser.parse_args()
    created = generate_starter_pack(Path(args.out_dir))
    print(f"Generated {len(created)} royalty-free SFX assets in {args.out_dir}")
