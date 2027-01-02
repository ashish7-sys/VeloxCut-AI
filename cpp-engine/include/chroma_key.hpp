#pragma once

#include <algorithm>
#include <cmath>
#include "color_pipeline.hpp"

namespace velox {

struct ChromaKeyParams {
  Rgb keyColor = { 0.0f, 1.0f, 0.0f };
  float intensity = 0.35f;     // [0..1]
  float smoothness = 0.15f;    // [0..1]
  float spillSuppress = 0.40f; // [0..1]
};

struct Rgba {
  float r;
  float g;
  float b;
  float a;
};

struct YCbCr {
  float y;
  float cb;
  float cr;
};

inline YCbCr rgbToYCbCr(Rgb c) {
  const float y  =  0.299f * c.r + 0.587f * c.g + 0.114f * c.b;
  const float cb = 0.5f - 0.168736f * c.r - 0.331264f * c.g + 0.5f * c.b;
  const float cr = 0.5f + 0.5f * c.r - 0.418688f * c.g - 0.081312f * c.b;
  return { y, cb, cr };
}

/**
 * Compute YCbCr chroma-key alpha mask with smooth feathering and green/blue spill suppression.
 */
inline Rgba applyChromaKey(Rgb px, const ChromaKeyParams& params) {
  const YCbCr src = rgbToYCbCr(px);
  const YCbCr key = rgbToYCbCr(params.keyColor);

  const float dcb = src.cb - key.cb;
  const float dcr = src.cr - key.cr;
  const float dist = std::sqrt(dcb * dcb + dcr * dcr);

  const float thresh = std::max(0.02f, params.intensity * 0.55f);
  const float feather = std::max(0.01f, params.smoothness * 0.35f);
  const float t = clamp01((dist - thresh) / feather);
  const float alpha = t * t * (3.0f - 2.0f * t);

  // Suppress green or blue edge spill proportional to proximity to key color
  float r = px.r;
  float g = px.g;
  float b = px.b;
  const float spillAmt = params.spillSuppress * (1.0f - alpha);
  if (params.keyColor.g >= params.keyColor.r && params.keyColor.g >= params.keyColor.b) {
    const float avgRB = 0.5f * (r + b);
    if (g > avgRB) g = g + (avgRB - g) * spillAmt;
  } else if (params.keyColor.b > params.keyColor.r) {
    const float avgRG = 0.5f * (r + g);
    if (b > avgRG) b = b + (avgRG - b) * spillAmt;
  }

  return { clamp01(r), clamp01(g), clamp01(b), alpha };
}

} // namespace velox
