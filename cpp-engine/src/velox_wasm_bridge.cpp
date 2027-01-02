#include "chroma_key.hpp"
#include "color_pipeline.hpp"
#include "keyframe_math.hpp"

#include <cstdint>

extern "C" {

const char* velox_engine_version() {
  return "velox-cpp-engine/3.1.0";
}

float velox_eval_cubic_bezier(float x, float x1, float y1, float x2, float y2) {
  return velox::evaluateCubicBezier(x, { x1, y1, x2, y2 });
}

float velox_eval_color_luma(
  float r,
  float g,
  float b,
  float exposure,
  float contrast,
  float saturation,
  float highlights,
  float shadows,
  float temperature,
  float tint
) {
  const velox::ColorParams p{ exposure, contrast, saturation, highlights, shadows, temperature, tint, 0.0f };
  const velox::Rgb out = velox::applyColorAdjust({ r, g, b }, p);
  return 0.2126f * out.r + 0.7152f * out.g + 0.0722f * out.b;
}

void velox_apply_chroma_key_rgba(
  std::uint8_t* rgba,
  std::int32_t pixelCount,
  float keyR,
  float keyG,
  float keyB,
  float intensity,
  float smoothness,
  float spillSuppress
) {
  if (!rgba || pixelCount <= 0) return;
  const velox::ChromaKeyParams params{ { keyR, keyG, keyB }, intensity, smoothness, spillSuppress };
  for (std::int32_t i = 0; i < pixelCount; ++i) {
    const std::int32_t o = i * 4;
    const velox::Rgba res = velox::applyChromaKey(
      { rgba[o] / 255.0f, rgba[o + 1] / 255.0f, rgba[o + 2] / 255.0f },
      params
    );
    rgba[o]     = static_cast<std::uint8_t>(velox::clamp01(res.r) * 255.0f);
    rgba[o + 1] = static_cast<std::uint8_t>(velox::clamp01(res.g) * 255.0f);
    rgba[o + 2] = static_cast<std::uint8_t>(velox::clamp01(res.b) * 255.0f);
    rgba[o + 3] = static_cast<std::uint8_t>(velox::clamp01(res.a) * 255.0f);
  }
}

} // extern "C"

#ifdef __EMSCRIPTEN__
#include <emscripten/bind.h>

EMSCRIPTEN_BINDINGS(velox_engine_module) {
  emscripten::function("version", &velox_engine_version);
  emscripten::function("evalCubicBezier", &velox_eval_cubic_bezier);
  emscripten::function("evalColorLuma", &velox_eval_color_luma);
}
#endif
