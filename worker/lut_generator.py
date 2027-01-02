#!/usr/bin/env python3
"""
VeloxCut AI v2 — Procedural 3D .cube LUT Generator (16 Built-in Looks)
Applied via FFmpeg lut3d filter during native 1080p60 rendering.
"""
from pathlib import Path
from typing import Callable, Tuple

ColorRGB = Tuple[float, float, float]


def _clamp(v: float) -> float:
    return max(0.0, min(1.0, v))


def _scurve(v: float, strength: float = 0.25) -> float:
    x = _clamp(v)
    s = x * x * (3.0 - 2.0 * x)
    return _clamp(x * (1.0 - strength) + s * strength)


def _apply_grade(
    r: float,
    g: float,
    b: float,
    contrast: float = 0.2,
    sat: float = 1.0,
    sh: ColorRGB = (0.0, 0.0, 0.0),
    hi: ColorRGB = (0.0, 0.0, 0.0),
    mono: bool = False,
) -> ColorRGB:
    r, g, b = _scurve(r, contrast), _scurve(g, contrast), _scurve(b, contrast)
    lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
    if mono:
        return (_clamp(lum), _clamp(lum), _clamp(lum))
    r = lum + (r - lum) * sat
    g = lum + (g - lum) * sat
    b = lum + (b - lum) * sat
    sh_w = 1.0 - lum
    hi_w = lum
    r = _clamp(r + sh[0] * sh_w + hi[0] * hi_w)
    g = _clamp(g + sh[1] * sh_w + hi[1] * hi_w)
    b = _clamp(b + sh[2] * sh_w + hi[2] * hi_w)
    return (r, g, b)


LUT_RECIPES: dict[str, Callable[[float, float, float], ColorRGB]] = {
    "lut_phonk_dark_teal": lambda r, g, b: _apply_grade(r, g, b, 0.45, 0.92, (-0.05, 0.04, 0.07), (0.06, 0.02, -0.04)),
    "lut_moody_cinema": lambda r, g, b: _apply_grade(r, g, b, 0.35, 0.85, (-0.03, 0.01, 0.05), (0.04, 0.02, -0.02)),
    "lut_anime_vibrant": lambda r, g, b: _apply_grade(r, g, b, 0.28, 1.32, (-0.01, 0.0, 0.04), (0.04, 0.02, 0.02)),
    "lut_vintage_35mm": lambda r, g, b: _apply_grade(r * 0.95 + 0.04, g * 0.94 + 0.03, b * 0.88 + 0.05, 0.15, 0.86, (0.03, 0.02, -0.02), (0.05, 0.02, -0.04)),
    "lut_high_contrast_bw": lambda r, g, b: _apply_grade(r, g, b, 0.55, 0.0, mono=True),
    "lut_warm_golden_hour": lambda r, g, b: _apply_grade(r, g, b, 0.2, 1.12, (0.03, 0.01, -0.03), (0.08, 0.04, -0.06)),
    "lut_midnight_cobalt": lambda r, g, b: _apply_grade(r, g, b, 0.38, 0.95, (-0.04, -0.01, 0.09), (0.02, 0.03, 0.04)),
    "lut_bleach_bypass": lambda r, g, b: _apply_grade(r, g, b, 0.62, 0.55, (-0.02, 0.0, 0.01), (0.02, 0.02, 0.0)),
    "lut_cyber_neon": lambda r, g, b: _apply_grade(r, g, b, 0.36, 1.28, (0.06, -0.03, 0.08), (-0.03, 0.06, 0.07)),
    "lut_matte_editorial": lambda r, g, b: _apply_grade(r * 0.96 + 0.03, g * 0.96 + 0.03, b * 0.96 + 0.03, 0.18, 0.94),
    "lut_emerald_noir": lambda r, g, b: _apply_grade(r, g, b, 0.42, 0.9, (-0.04, 0.06, 0.03), (0.03, 0.03, 0.0)),
    "lut_desert_ochre": lambda r, g, b: _apply_grade(r, g, b, 0.24, 1.05, (0.04, 0.02, -0.04), (0.07, 0.04, -0.05)),
    "lut_clean_studio": lambda r, g, b: _apply_grade(r, g, b, 0.12, 1.02),
    "lut_tokyo_drift": lambda r, g, b: _apply_grade(r, g, b, 0.44, 1.15, (-0.06, 0.04, 0.08), (0.08, 0.04, -0.05)),
    "lut_silver_chrome": lambda r, g, b: _apply_grade(r * 0.96, g * 0.98, b * 1.04, 0.4, 0.12),
    "lut_sunset_velvet": lambda r, g, b: _apply_grade(r, g, b, 0.26, 1.1, (0.02, -0.02, 0.06), (0.08, 0.02, 0.0)),
}


def write_cube_lut(path: Path, name: str, fn: Callable[[float, float, float], ColorRGB], size: int = 17) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    lines = [
        f'TITLE "{name}"',
        f"LUT_3D_SIZE {size}",
        "DOMAIN_MIN 0.0 0.0 0.0",
        "DOMAIN_MAX 1.0 1.0 1.0",
    ]
    denom = float(size - 1)
    for bi in range(size):
        b = bi / denom
        for gi in range(size):
            g = gi / denom
            for ri in range(size):
                r = ri / denom
                nr, ng, nb = fn(r, g, b)
                lines.append(f"{nr:.5f} {ng:.5f} {nb:.5f}")
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def generate_all_luts(out_dir: Path, size: int = 17) -> list[str]:
    out = []
    for lut_id, fn in LUT_RECIPES.items():
        target = out_dir / f"{lut_id}.cube"
        write_cube_lut(target, lut_id, fn, size=size)
        out.append(str(target))
    return out


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description="Generate 16 mathematical .cube LUTs")
    parser.add_argument("--out-dir", default="./assets/luts")
    parser.add_argument("--size", type=int, default=17)
    args = parser.parse_args()
    created = generate_all_luts(Path(args.out_dir), size=args.size)
    print(f"Generated {len(created)} .cube LUT presets in {args.out_dir}")
