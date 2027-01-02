#pragma once

#include <algorithm>
#include <cmath>
#include <cstddef>

namespace velox {

struct CubicBezier {
  float x1;
  float y1;
  float x2;
  float y2;
};

struct SpeedPoint {
  float progress; // [0..1]
  float speed;    // [0.1..8.0]
};

inline float clampf(float v, float lo, float hi) {
  return std::max(lo, std::min(hi, v));
}

inline float sampleCurve(float a, float b, float t) {
  const float inv = 1.0f - t;
  return 3.0f * inv * inv * t * a + 3.0f * inv * t * t * b + t * t * t;
}

inline float sampleCurveDerivative(float a, float b, float t) {
  const float inv = 1.0f - t;
  return 3.0f * inv * inv * a + 6.0f * inv * t * (b - a) + 3.0f * t * t * (1.0f - b);
}

/**
 * Solve cubic-bezier(x1, y1, x2, y2) for eased progress y at linear time x in [0, 1].
 * Mirrors src/engine/capcutKeyframeEngine.ts identically.
 */
inline float evaluateCubicBezier(float x, const CubicBezier& c) {
  if (x <= 0.0f) return 0.0f;
  if (x >= 1.0f) return 1.0f;
  if (c.x1 == c.y1 && c.x2 == c.y2) return x;

  float t = x;
  for (int i = 0; i < 6; ++i) {
    const float err = sampleCurve(c.x1, c.x2, t) - x;
    const float d = sampleCurveDerivative(c.x1, c.x2, t);
    if (std::fabs(err) < 1e-5f || std::fabs(d) < 1e-5f) break;
    t = clampf(t - err / d, 0.0f, 1.0f);
  }

  float lo = 0.0f;
  float hi = 1.0f;
  for (int i = 0; i < 8; ++i) {
    const float val = sampleCurve(c.x1, c.x2, t);
    if (std::fabs(val - x) < 1e-5f) break;
    if (val < x) lo = t;
    else hi = t;
    t = 0.5f * (lo + hi);
  }

  return sampleCurve(c.y1, c.y2, t);
}

/**
 * Linearly interpolate piecewise Speed Curve points (Montage, Hero, Bullet, Jump Cut, Flash In/Out).
 */
inline float evaluateSpeedCurve(const SpeedPoint* pts, std::size_t count, float progress) {
  if (!pts || count == 0) return 1.0f;
  const float p = clampf(progress, 0.0f, 1.0f);
  if (p <= pts[0].progress) return pts[0].speed;
  if (p >= pts[count - 1].progress) return pts[count - 1].speed;

  for (std::size_t i = 0; i + 1 < count; ++i) {
    const SpeedPoint& a = pts[i];
    const SpeedPoint& b = pts[i + 1];
    if (p >= a.progress && p <= b.progress) {
      const float span = std::max(1e-4f, b.progress - a.progress);
      const float u = (p - a.progress) / span;
      return a.speed + (b.speed - a.speed) * u;
    }
  }
  return 1.0f;
}

} // namespace velox
