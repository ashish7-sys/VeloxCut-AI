#pragma once

#include <algorithm>
#include <cmath>
#include <cstddef>

namespace velox {

struct ColorParams {
  float exposure = 0.0f;    // [-1..1]
  float contrast = 1.0f;    // [0.5..1.8]
  float saturation = 1.0f;  // [0..2]
  float highlights = 0.0f;  // [-1..1]
  float shadows = 0.0f;     // [-1..1]
  float temperature = 0.0f; // [-1..1]
  float tint = 0.0f;        // [-1..1]
  float vignette = 0.0f;    // [0..1]
};

struct Rgb {
  float r;
  float g;
  float b;
};

inline float clamp01(float v) {
  return std::max(0.0f, std::min(1.0f, v));
}

/**
 * Apply Exposure, Contrast, Highlights/Shadows, Temperature/Tint, and Saturation
 * to a normalized linear RGB pixel [0..1].
 */
inline Rgb applyColorAdjust(Rgb px, const ColorParams& p) {
  const float gain = std::pow(2.0f, p.exposure * 0.85f);
  float r = px.r * gain;
  float g = px.g * gain;
  float b = px.b * gain;

  const float luma = 0.2126f * r + 0.7152f * g + 0.0722f * b;
  const float shadowMask = 1.0f - clamp01(luma * 2.0f);
  const float highMask = clamp01((luma - 0.5f) * 2.0f);
  const float toneShift = p.shadows * 0.24f * shadowMask + p.highlights * 0.24f * highMask;
  r += toneShift;
  g += toneShift;
  b += toneShift;

  r = (r - 0.5f) * p.contrast + 0.5f;
  g = (g - 0.5f) * p.contrast + 0.5f;
  b = (b - 0.5f) * p.contrast + 0.5f;

  r += p.temperature * 0.14f;
  b -= p.temperature * 0.14f;
  g += p.tint * 0.09f;

  const float postLuma = 0.2126f * r + 0.7152f * g + 0.0722f * b;
  r = postLuma + (r - postLuma) * p.saturation;
  g = postLuma + (g - postLuma) * p.saturation;
  b = postLuma + (b - postLuma) * p.saturation;

  return { clamp01(r), clamp01(g), clamp01(b) };
}

/**
 * Trilinear 3D LUT sampling for cube size N (e.g., 17 or 33).
 * Layout: row-major RGB float triplets [N * N * N * 3].
 */
inline Rgb sampleLut3D(const float* lut, std::size_t size, Rgb in, float intensity) {
  if (!lut || size < 2) return in;
  const float maxIdx = static_cast<float>(size - 1);
  const float rf = clamp01(in.r) * maxIdx;
  const float gf = clamp01(in.g) * maxIdx;
  const float bf = clamp01(in.b) * maxIdx;

  const std::size_t r0 = static_cast<std::size_t>(std::floor(rf));
  const std::size_t g0 = static_cast<std::size_t>(std::floor(gf));
  const std::size_t b0 = static_cast<std::size_t>(std::floor(bf));
  const std::size_t r1 = std::min(size - 1, r0 + 1);
  const std::size_t g1 = std::min(size - 1, g0 + 1);
  const std::size_t b1 = std::min(size - 1, b0 + 1);

  const float dr = rf - r0;
  const float dg = gf - g0;
  const float db = bf - b0;

  auto fetch = [&](std::size_t r, std::size_t g, std::size_t b) -> Rgb {
    const std::size_t idx = ((b * size + g) * size + r) * 3;
    return { lut[idx], lut[idx + 1], lut[idx + 2] };
  };

  auto lerpRgb = [](Rgb a, Rgb b, float t) -> Rgb {
    return { a.r + (b.r - a.r) * t, a.g + (b.g - a.g) * t, a.b + (b.b - a.b) * t };
  };

  const Rgb c00 = lerpRgb(fetch(r0, g0, b0), fetch(r1, g0, b0), dr);
  const Rgb c10 = lerpRgb(fetch(r0, g1, b0), fetch(r1, g1, b0), dr);
  const Rgb c01 = lerpRgb(fetch(r0, g0, b1), fetch(r1, g0, b1), dr);
  const Rgb c11 = lerpRgb(fetch(r0, g1, b1), fetch(r1, g1, b1), dr);
  const Rgb mapped = lerpRgb(lerpRgb(c00, c10, dg), lerpRgb(c01, c11, dg), db);
  return lerpRgb(in, mapped, clamp01(intensity));
}

} // namespace velox
