/**
 * VeloxCut AI — Extended Pro VFX Shaders, Procedural Generators & Transition Catalog
 * Maps IDs 231..315 to real client-side WebGL/Canvas/CSS effects and custom GLSL validation.
 */
import type { ProClipEffectNode } from "../../types/editor";

export interface ProShaderPreset {
  id: string;
  name: string;
  category: "Light & Glow" | "Lens & Distort" | "Glitch & Retro" | "Blur & Stylize" | "Generators";
  defaultIntensity: number;
  cssFilterFn: (intensity: number) => string;
  overlayTint?: string;
}

export const PRO_VFX_SHADERS_CATALOG: ProShaderPreset[] = [
  { id: "optical-glow", name: "Multi-Pass Optical Glow", category: "Light & Glow", defaultIntensity: 0.65, cssFilterFn: (i) => `brightness(${1 + i * 0.22}) contrast(${1 + i * 0.14}) drop-shadow(0 0 ${Math.round(i * 18)}px rgba(230,190,122,0.55))` },
  { id: "edge-neon", name: "Edge Neon Find-Edges", category: "Light & Glow", defaultIntensity: 0.7, cssFilterFn: (i) => `contrast(${1 + i * 0.9}) saturate(${1 + i * 0.85})` },
  { id: "anamorphic-flare", name: "Anamorphic Lens Flare", category: "Light & Glow", defaultIntensity: 0.6, cssFilterFn: (i) => `brightness(${1 + i * 0.16})`, overlayTint: "rgba(255, 180, 100, 0.28)" },
  { id: "god-rays", name: "Volumetric God Rays", category: "Light & Glow", defaultIntensity: 0.55, cssFilterFn: (i) => `brightness(${1 + i * 0.14}) contrast(${1 + i * 0.08})` },
  { id: "light-sweep", name: "Glass Light Sweep", category: "Light & Glow", defaultIntensity: 0.7, cssFilterFn: (i) => `brightness(${1 + i * 0.12})` },
  { id: "strobe-flicker", name: "Strobe Beat Flicker", category: "Light & Glow", defaultIntensity: 0.6, cssFilterFn: (i) => `contrast(${1 + i * 0.3})` },
  { id: "chromatic-split", name: "Chromatic Aberration RGB", category: "Lens & Distort", defaultIntensity: 0.65, cssFilterFn: (i) => `saturate(${1 + i * 0.35}) contrast(${1 + i * 0.15})` },
  { id: "fisheye-warp", name: "Fisheye / Defish Lens", category: "Lens & Distort", defaultIntensity: 0.5, cssFilterFn: () => "" },
  { id: "kaleido-prism", name: "Kaleidoscope Prism Tiles", category: "Lens & Distort", defaultIntensity: 0.6, cssFilterFn: (i) => `saturate(${1 + i * 0.4})` },
  { id: "motion-tile", name: "Mirrored Motion Tile", category: "Lens & Distort", defaultIntensity: 0.8, cssFilterFn: () => "" },
  { id: "wave-warp", name: "Sine Wave Warp", category: "Lens & Distort", defaultIntensity: 0.5, cssFilterFn: () => "" },
  { id: "ripple-drop", name: "Water Ripple Concentric", category: "Lens & Distort", defaultIntensity: 0.55, cssFilterFn: () => "" },
  { id: "twirl-bulge", name: "Twirl & Bulge Warp", category: "Lens & Distort", defaultIntensity: 0.5, cssFilterFn: () => "" },
  { id: "datamosh-smear", name: "Glitch & Datamosh", category: "Glitch & Retro", defaultIntensity: 0.7, cssFilterFn: (i) => `contrast(${1 + i * 0.45}) hue-rotate(${Math.round(i * 22)}deg)` },
  { id: "pixel-sort", name: "Luma Pixel Sorter", category: "Glitch & Retro", defaultIntensity: 0.6, cssFilterFn: (i) => `contrast(${1 + i * 0.35}) saturate(${1 + i * 0.3})` },
  { id: "vhs-crt", name: "VHS / CRT Scanlines", category: "Glitch & Retro", defaultIntensity: 0.75, cssFilterFn: (i) => `contrast(${1 + i * 0.15}) sepia(${i * 0.22})` },
  { id: "gaussian-blur", name: "Gaussian / Box Blur", category: "Blur & Stylize", defaultIntensity: 0.45, cssFilterFn: (i) => `blur(${(i * 12).toFixed(1)}px)` },
  { id: "radial-zoom-blur", name: "Radial Zoom Blur", category: "Blur & Stylize", defaultIntensity: 0.6, cssFilterFn: (i) => `blur(${(i * 4).toFixed(1)}px) contrast(${1 + i * 0.15})` },
  { id: "lens-bokeh", name: "Camera Iris Bokeh Blur", category: "Blur & Stylize", defaultIntensity: 0.55, cssFilterFn: (i) => `blur(${(i * 7).toFixed(1)}px) brightness(${1 + i * 0.1})` },
  { id: "tilt-shift", name: "Tilt-Shift Miniature", category: "Blur & Stylize", defaultIntensity: 0.6, cssFilterFn: (i) => `saturate(${1 + i * 0.35}) contrast(${1 + i * 0.15})` },
  { id: "unsharp-mask", name: "Unsharp Mask Crisp", category: "Blur & Stylize", defaultIntensity: 0.65, cssFilterFn: (i) => `contrast(${1 + i * 0.35})` },
  { id: "pixelate-censor", name: "Mosaic Pixelate Censor", category: "Blur & Stylize", defaultIntensity: 0.6, cssFilterFn: (i) => `blur(${(i * 2).toFixed(1)}px)` },
  { id: "halftone-cmyk", name: "CMYK Newspaper Halftone", category: "Blur & Stylize", defaultIntensity: 0.7, cssFilterFn: (i) => `contrast(${1 + i * 0.55}) saturate(${1 + i * 0.2})` },
  { id: "cel-oil", name: "Cartoon / Kuwahara Oil", category: "Blur & Stylize", defaultIntensity: 0.65, cssFilterFn: (i) => `contrast(${1 + i * 0.4}) saturate(${1 + i * 0.45})` },
  { id: "ascii-matrix", name: "Matrix / ASCII Code", category: "Blur & Stylize", defaultIntensity: 0.7, cssFilterFn: (i) => `grayscale(${i * 0.4}) hue-rotate(85deg) contrast(${1 + i * 0.5})` },
  { id: "anaglyph-3d", name: "3D Anaglyph Red-Cyan", category: "Blur & Stylize", defaultIntensity: 0.75, cssFilterFn: (i) => `contrast(${1 + i * 0.25}) saturate(${1 + i * 0.3})` },
  { id: "solarize-colorama", name: "Colorama Palette Cycle", category: "Blur & Stylize", defaultIntensity: 0.6, cssFilterFn: (i) => `hue-rotate(${Math.round(i * 180)}deg) saturate(${1 + i * 0.5})` },
  { id: "rain-lens", name: "Weather: Lens Rain", category: "Generators", defaultIntensity: 0.6, cssFilterFn: () => "" },
  { id: "snow-fall", name: "Weather: Falling Snow", category: "Generators", defaultIntensity: 0.6, cssFilterFn: () => "" },
  { id: "particles-3d", name: "3D Ember Particles", category: "Generators", defaultIntensity: 0.7, cssFilterFn: () => "" },
  { id: "fractal-noise", name: "Fractal Perlin Clouds", category: "Generators", defaultIntensity: 0.5, cssFilterFn: () => "" },
  { id: "cinema-bars", name: "2.39:1 Cinema Letterbox", category: "Generators", defaultIntensity: 1.0, cssFilterFn: () => "" },
  { id: "rec-hud", name: "REC Timecode Viewfinder", category: "Generators", defaultIntensity: 1.0, cssFilterFn: () => "" },
];

export interface ProTransitionPreset {
  id: string;
  name: string;
  category: "Dissolve & Light" | "Camera Motion" | "3D & Geometric" | "Wipe & Iris" | "Stylized Shader";
  defaultDurationSec: number;
}

export const PRO_TRANSITIONS_CATALOG: ProTransitionPreset[] = [
  { id: "CrossDissolve", name: "Cross Dissolve", category: "Dissolve & Light", defaultDurationSec: 0.45 },
  { id: "AdditiveDissolve", name: "Additive Glow Dissolve", category: "Dissolve & Light", defaultDurationSec: 0.5 },
  { id: "DipBlack", name: "Film Dip to Black", category: "Dissolve & Light", defaultDurationSec: 0.5 },
  { id: "DipWhite", name: "Flash Dip to White", category: "Dissolve & Light", defaultDurationSec: 0.4 },
  { id: "LightLeak", name: "35mm Light Leak Flash", category: "Dissolve & Light", defaultDurationSec: 0.55 },
  { id: "FilmBurn", name: "Film Burn Matte", category: "Dissolve & Light", defaultDurationSec: 0.6 },
  { id: "SimpleZoom", name: "Seamless Motion Zoom In", category: "Camera Motion", defaultDurationSec: 0.45 },
  { id: "ZoomOutTile", name: "Mirrored Motion Zoom Out", category: "Camera Motion", defaultDurationSec: 0.45 },
  { id: "WhipPanLeft", name: "Whip Pan Swish Left", category: "Camera Motion", defaultDurationSec: 0.35 },
  { id: "WhipPanRight", name: "Whip Pan Swish Right", category: "Camera Motion", defaultDurationSec: 0.35 },
  { id: "Spin3D", name: "Seamless 3D Roll Spin", category: "3D & Geometric", defaultDurationSec: 0.5 },
  { id: "Cube3D", name: "3D Perspective Cube", category: "3D & Geometric", defaultDurationSec: 0.6 },
  { id: "DoorSwing", name: "3D Door Swing Fold", category: "3D & Geometric", defaultDurationSec: 0.55 },
  { id: "LumaFade", name: "Luma Gradient Wipe", category: "Wipe & Iris", defaultDurationSec: 0.5 },
  { id: "IrisCircle", name: "Circle Iris Opening", category: "Wipe & Iris", defaultDurationSec: 0.5 },
  { id: "ShutterBlink", name: "Camera Aperture Blink", category: "Wipe & Iris", defaultDurationSec: 0.35 },
  { id: "GlitchTear", name: "RGB Glitch & Datamosh", category: "Stylized Shader", defaultDurationSec: 0.4 },
  { id: "LiquidMelt", name: "Liquid Melt Warp", category: "Stylized Shader", defaultDurationSec: 0.6 },
  { id: "GlassShatter", name: "Glass Slice Shatter", category: "Stylized Shader", defaultDurationSec: 0.55 },
  { id: "PaperRip", name: "Collage Paper Rip", category: "Stylized Shader", defaultDurationSec: 0.5 },
];

export function buildEffectStackCssFilter(stack?: ProClipEffectNode[]): string {
  if (!stack || stack.length === 0) return "";
  const active = stack.some((n) => n.enabled && n.solo)
    ? stack.filter((n) => n.enabled && n.solo)
    : stack.filter((n) => n.enabled);
  const parts: string[] = [];
  for (const node of active) {
    const def = PRO_VFX_SHADERS_CATALOG.find((s) => s.id === node.presetId);
    if (def) {
      const f = def.cssFilterFn(node.intensity);
      if (f) parts.push(f);
    }
  }
  return parts.join(" ");
}

/** Validates custom GLSL fragment shader source safely before WebGL compilation */
export function validateCustomGlslShader(source: string): { ok: boolean; error?: string } {
  const trimmed = source.trim();
  if (!trimmed) return { ok: false, error: "Shader code is empty." };
  if (!trimmed.includes("main(") && !trimmed.includes("main (")) {
    return { ok: false, error: "Fragment shader must define void main()." };
  }
  if (!trimmed.includes("gl_FragColor") && !trimmed.includes("outColor") && !trimmed.includes("fragColor")) {
    return { ok: false, error: "Shader must output to fragColor or gl_FragColor." };
  }
  return { ok: true };
}

export const STARTER_CUSTOM_GLSL_SHADER = `precision mediump float;
uniform sampler2D u_tex;
uniform float u_time;
uniform float u_intensity;
varying vec2 v_uv;

void main() {
  vec2 uv = v_uv;
  float wave = sin(uv.y * 28.0 + u_time * 6.0) * 0.008 * u_intensity;
  float r = texture2D(u_tex, uv + vec2(wave + 0.004 * u_intensity, 0.0)).r;
  float g = texture2D(u_tex, uv).g;
  float b = texture2D(u_tex, uv - vec2(wave + 0.004 * u_intensity, 0.0)).b;
  float scan = 0.92 + 0.08 * sin(uv.y * 240.0);
  gl_FragColor = vec4(vec3(r, g, b) * scan, 1.0);
}`;
