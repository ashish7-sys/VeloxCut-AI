/**
 * VeloxCut AI — Real-Time WebGL2 Live Video Texture & Color Grading Renderer
 * Calls gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
 * on every animation frame (and immediately on seeked events during scrubbing)
 * so real <video> frames are ALWAYS rendered through LUTs, Adjust sliders, and
 * Effects without Android WebView / Chromium black-layer compositing bugs.
 */
import type { ColorAdjustments, CropRect } from "../types/editor";
import { LUT_LOOKS_CATALOG } from "./shaders";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Pure aspect-preserving contain fit rectangle (zero crop, zero stretch).
 */
export function computeContainDrawRect(
  srcWidth: number,
  srcHeight: number,
  dstWidth: number,
  dstHeight: number,
): Rect {
  const sw = Math.max(1, srcWidth);
  const sh = Math.max(1, srcHeight);
  const dw = Math.max(1, dstWidth);
  const dh = Math.max(1, dstHeight);
  const scale = Math.min(dw / sw, dh / sh);
  const w = sw * scale;
  const h = sh * scale;
  return {
    x: (dw - w) * 0.5,
    y: (dh - h) * 0.5,
    w,
    h,
  };
}

export interface SourceCropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

/**
 * Pure normalized [0..1] crop -> pixel source rectangle converter reused by
 * both the 2D canvas fallback and localVideoExporter.ts.
 */
export function computeCropSourceRect(
  srcWidth: number,
  srcHeight: number,
  crop?: CropRect,
): SourceCropRect {
  const nw = Math.max(1, srcWidth);
  const nh = Math.max(1, srcHeight);
  if (!crop) {
    return { sx: 0, sy: 0, sw: nw, sh: nh };
  }
  const w = Math.max(0.05, Math.min(1, Number.isFinite(crop.width) ? crop.width : 1));
  const h = Math.max(0.05, Math.min(1, Number.isFinite(crop.height) ? crop.height : 1));
  const x = Math.max(0, Math.min(1 - w, Number.isFinite(crop.x) ? crop.x : 0));
  const y = Math.max(0, Math.min(1 - h, Number.isFinite(crop.y) ? crop.y : 0));
  return {
    sx: x * nw,
    sy: y * nh,
    sw: w * nw,
    sh: h * nh,
  };
}

export interface LutTintSpec {
  contrastMul: number;
  satMul: number;
  brightMul: number;
  tintR: number;
  tintG: number;
  tintB: number;
  sepia: number;
}

const DEFAULT_LUT_TINT: LutTintSpec = {
  contrastMul: 1,
  satMul: 1,
  brightMul: 1,
  tintR: 0,
  tintG: 0,
  tintB: 0,
  sepia: 0,
};

/**
 * Maps any LUT preset id (including synced LUTs) to fast GPU uniform parameters.
 */
export function resolveLutUniformTint(lutId?: string): LutTintSpec {
  if (!lutId || lutId === "none") return DEFAULT_LUT_TINT;
  const def = LUT_LOOKS_CATALOG.find((l) => l.id === lutId);
  const css = (def?.cssFilter || "").toLowerCase();

  const readFn = (name: string, fallback: number): number => {
    const m = css.match(new RegExp(`${name}\\(([\\d.]+)\\)`));
    return m ? Number(m[1]) : fallback;
  };

  let tintR = 0;
  let tintG = 0;
  let tintB = 0;
  const idLow = lutId.toLowerCase();
  if (idLow.includes("teal") || idLow.includes("cyber") || idLow.includes("cold") || idLow.includes("ice")) {
    tintR = -0.05;
    tintG = 0.02;
    tintB = 0.08;
  } else if (idLow.includes("warm") || idLow.includes("gold") || idLow.includes("sunset") || idLow.includes("amber")) {
    tintR = 0.09;
    tintG = 0.04;
    tintB = -0.05;
  } else if (idLow.includes("ruby") || idLow.includes("phonk") || idLow.includes("crimson") || idLow.includes("neon")) {
    tintR = 0.07;
    tintG = -0.03;
    tintB = 0.06;
  } else if (idLow.includes("matrix") || idLow.includes("emerald")) {
    tintR = -0.04;
    tintG = 0.08;
    tintB = -0.02;
  }

  return {
    contrastMul: readFn("contrast", 1),
    satMul: readFn("saturate", 1),
    brightMul: readFn("brightness", 1),
    tintR,
    tintG,
    tintB,
    sepia: readFn("sepia", 0),
  };
}

export interface WebGL2FrameParams {
  adjust: ColorAdjustments | null;
  velocityBoost?: boolean;
  halationBoost?: boolean;
  crop?: CropRect;
  scale?: number;
  rotationDeg?: number;
  flipX?: boolean;
  flipY?: boolean;
  chromaKey?: {
    enabled: boolean;
    hexColor: string;
    intensity: number;
  };
}

export interface WebGL2VideoRenderer {
  readonly isWebGL2: boolean;
  renderFrame: (
    source: TexImageSource,
    srcW: number,
    srcH: number,
    params: WebGL2FrameParams,
  ) => boolean;
  clear: () => void;
  dispose: () => void;
}

const VERTEX_SHADER_SRC = `#version 300 es
in vec2 a_pos;
in vec2 a_uv;
uniform vec4 u_crop;
uniform float u_scale;
uniform float u_rotation;
uniform float u_flipX;
uniform float u_flipY;
uniform float u_aspect;
out vec2 v_uv;
void main() {
  vec2 p = vec2(a_pos.x * u_flipX * u_scale, a_pos.y * u_flipY * u_scale);
  if (abs(u_rotation) > 0.0001) {
    float s = sin(u_rotation);
    float c = cos(u_rotation);
    vec2 pa = vec2(p.x * u_aspect, p.y);
    p = vec2((pa.x * c - pa.y * s) / u_aspect, pa.x * s + pa.y * c);
  }
  v_uv = vec2(u_crop.x + a_uv.x * u_crop.z, u_crop.y + a_uv.y * u_crop.w);
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const FRAGMENT_SHADER_SRC = `#version 300 es
precision mediump float;
in vec2 v_uv;
uniform sampler2D u_tex;
uniform float u_exposure;
uniform float u_contrast;
uniform float u_saturation;
uniform float u_temperature;
uniform float u_tint;
uniform float u_highlights;
uniform float u_shadows;
uniform vec3 u_lutTint;
uniform float u_sepia;
uniform float u_lutMix;
uniform float u_brightMul;
uniform float u_chromaEnabled;
uniform vec3 u_chromaColor;
uniform float u_chromaThreshold;
out vec4 outColor;

void main() {
  vec4 tex = texture(u_tex, v_uv);
  vec3 c = tex.rgb;

  // Exposure & LUT brightness
  c *= pow(2.0, u_exposure) * u_brightMul;

  // Shadows & highlights lift
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float shadowMask = 1.0 - smoothstep(0.0, 0.55, lum);
  float hiMask = smoothstep(0.45, 1.0, lum);
  c += u_shadows * 0.28 * shadowMask;
  c += u_highlights * 0.28 * hiMask;

  // Contrast
  c = (c - 0.5) * u_contrast + 0.5;

  // Saturation
  float gray = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(gray), c, u_saturation);

  // Temperature & tint
  c.r += u_temperature * 0.14;
  c.b -= u_temperature * 0.14;
  c.g += u_tint * 0.10;

  // LUT color tint & sepia blend
  vec3 sepiaCol = vec3(
    dot(c, vec3(0.393, 0.769, 0.189)),
    dot(c, vec3(0.349, 0.686, 0.168)),
    dot(c, vec3(0.272, 0.534, 0.131))
  );
  c = mix(c, sepiaCol, clamp(u_sepia * u_lutMix, 0.0, 1.0));
  c += u_lutTint * u_lutMix;

  float alpha = tex.a;
  if (u_chromaEnabled > 0.5) {
    float dist = distance(tex.rgb, u_chromaColor);
    alpha *= smoothstep(u_chromaThreshold * 0.55, u_chromaThreshold * 1.15, dist);
  }

  outColor = vec4(clamp(c, 0.0, 1.0), alpha);
}`;

function parseHexColorRgb(hex: string): [number, number, number] {
  const clean = (hex || "#00ff00").replace(/^#/, "");
  if (clean.length === 6) {
    return [
      parseInt(clean.slice(0, 2), 16) / 255,
      parseInt(clean.slice(2, 4), 16) / 255,
      parseInt(clean.slice(4, 6), 16) / 255,
    ];
  }
  return [0, 1, 0];
}

function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string,
): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, source);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

export function createWebGL2VideoRenderer(
  canvas: HTMLCanvasElement,
): WebGL2VideoRenderer | null {
  let gl: WebGL2RenderingContext | null = null;
  try {
    gl = canvas.getContext("webgl2", {
      alpha: true,
      antialias: true,
      premultipliedAlpha: false,
      preserveDrawingBuffer: true,
    });
  } catch {
    gl = null;
  }
  if (!gl) return null;

  const vert = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
  const frag = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
  if (!vert || !frag) {
    if (vert) gl.deleteShader(vert);
    if (frag) gl.deleteShader(frag);
    return null;
  }

  const prog = gl.createProgram();
  if (!prog) return null;
  gl.attachShader(prog, vert);
  gl.attachShader(prog, frag);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    gl.deleteProgram(prog);
    gl.deleteShader(vert);
    gl.deleteShader(frag);
    return null;
  }

  const posBuf = gl.createBuffer();
  const uvBuf = gl.createBuffer();
  const tex = gl.createTexture();
  if (!posBuf || !uvBuf || !tex) return null;

  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

  // UV coordinates flipped vertically for WebGL clip space
  gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([0, 1, 1, 1, 0, 0, 1, 0]),
    gl.STATIC_DRAW,
  );

  const locPos = gl.getAttribLocation(prog, "a_pos");
  const locUv = gl.getAttribLocation(prog, "a_uv");
  const uTex = gl.getUniformLocation(prog, "u_tex");
  const uExposure = gl.getUniformLocation(prog, "u_exposure");
  const uContrast = gl.getUniformLocation(prog, "u_contrast");
  const uSaturation = gl.getUniformLocation(prog, "u_saturation");
  const uTemperature = gl.getUniformLocation(prog, "u_temperature");
  const uTint = gl.getUniformLocation(prog, "u_tint");
  const uHighlights = gl.getUniformLocation(prog, "u_highlights");
  const uShadows = gl.getUniformLocation(prog, "u_shadows");
  const uLutTint = gl.getUniformLocation(prog, "u_lutTint");
  const uSepia = gl.getUniformLocation(prog, "u_sepia");
  const uLutMix = gl.getUniformLocation(prog, "u_lutMix");
  const uBrightMul = gl.getUniformLocation(prog, "u_brightMul");
  const uChromaEnabled = gl.getUniformLocation(prog, "u_chromaEnabled");
  const uChromaColor = gl.getUniformLocation(prog, "u_chromaColor");
  const uChromaThreshold = gl.getUniformLocation(prog, "u_chromaThreshold");
  const uCrop = gl.getUniformLocation(prog, "u_crop");
  const uScale = gl.getUniformLocation(prog, "u_scale");
  const uRotation = gl.getUniformLocation(prog, "u_rotation");
  const uFlipX = gl.getUniformLocation(prog, "u_flipX");
  const uFlipY = gl.getUniformLocation(prog, "u_flipY");
  const uAspect = gl.getUniformLocation(prog, "u_aspect");

  const posArray = new Float32Array(8);
  let svgRasterCanvas: HTMLCanvasElement | null = null;

  return {
    isWebGL2: true,
    renderFrame(source, srcW, srcH, params) {
      if (!gl || gl.isContextLost() || srcW < 1 || srcH < 1) return false;
      let uploadSource: TexImageSource = source;
      if (
        typeof HTMLImageElement !== "undefined" &&
        source instanceof HTMLImageElement &&
        /\.svg(\?|$)|^data:image\/svg\+xml/i.test(source.currentSrc || source.src || "")
      ) {
        if (!svgRasterCanvas) svgRasterCanvas = document.createElement("canvas");
        const rw = Math.min(1080, Math.max(2, Math.round(srcW)));
        const rh = Math.min(1920, Math.max(2, Math.round(srcH)));
        if (svgRasterCanvas.width !== rw || svgRasterCanvas.height !== rh) {
          svgRasterCanvas.width = rw;
          svgRasterCanvas.height = rh;
        }
        const rctx = svgRasterCanvas.getContext("2d");
        if (!rctx) return false;
        rctx.clearRect(0, 0, rw, rh);
        rctx.drawImage(source, 0, 0, rw, rh);
        uploadSource = svgRasterCanvas;
      }
      const cw = Math.max(2, canvas.width);
      const ch = Math.max(2, canvas.height);
      const cropRect = computeCropSourceRect(srcW, srcH, params.crop);
      const rect = computeContainDrawRect(cropRect.sw, cropRect.sh, cw, ch);

      // Convert pixel rect into clip space [-1..1]
      const x0 = (rect.x / cw) * 2 - 1;
      const x1 = ((rect.x + rect.w) / cw) * 2 - 1;
      const y0 = 1 - ((rect.y + rect.h) / ch) * 2;
      const y1 = 1 - (rect.y / ch) * 2;

      posArray[0] = x0; posArray[1] = y0;
      posArray[2] = x1; posArray[3] = y0;
      posArray[4] = x0; posArray[5] = y1;
      posArray[6] = x1; posArray[7] = y1;

      try {
        gl.viewport(0, 0, cw, ch);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);

        gl.useProgram(prog);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          uploadSource,
        );
        gl.uniform1i(uTex, 0);

        const adj = params.adjust;
        const lut = resolveLutUniformTint(adj?.lutId);
        const lutMix = adj?.lutId && adj.lutId !== "none" ? (adj.lutIntensity ?? 1) : 0;
        const contrastVal =
          (adj?.contrast ?? 1) *
          (1 + (lut.contrastMul - 1) * lutMix) *
          (params.velocityBoost ? 1.12 : 1);
        const satVal =
          (adj?.saturation ?? 1) *
          (1 + (lut.satMul - 1) * lutMix) *
          (params.halationBoost ? 1.1 : 1);
        const brightMul =
          (1 + (lut.brightMul - 1) * lutMix) *
          (params.velocityBoost ? 1.06 : 1) *
          (params.halationBoost ? 1.04 : 1);

        gl.uniform1f(uExposure, adj?.exposure ?? 0);
        gl.uniform1f(uContrast, contrastVal);
        gl.uniform1f(uSaturation, satVal);
        gl.uniform1f(uTemperature, adj?.temperature ?? 0);
        gl.uniform1f(uTint, adj?.tint ?? 0);
        gl.uniform1f(uHighlights, adj?.highlights ?? 0);
        gl.uniform1f(uShadows, adj?.shadows ?? 0);
        gl.uniform3f(uLutTint, lut.tintR, lut.tintG, lut.tintB);
        gl.uniform1f(uSepia, lut.sepia);
        gl.uniform1f(uLutMix, lutMix);
        gl.uniform1f(uBrightMul, brightMul);

        const ck = params.chromaKey;
        gl.uniform1f(uChromaEnabled, ck?.enabled ? 1 : 0);
        const [cr, cg, cb] = parseHexColorRgb(ck?.hexColor || "#00ff00");
        gl.uniform3f(uChromaColor, cr, cg, cb);
        gl.uniform1f(uChromaThreshold, ck?.enabled ? Math.max(0.18, ck.intensity * 0.65) : 0);

        const cx = params.crop ? Math.max(0, Math.min(0.95, params.crop.x)) : 0;
        const cy = params.crop ? Math.max(0, Math.min(0.95, params.crop.y)) : 0;
        const crw = params.crop ? Math.max(0.05, Math.min(1 - cx, params.crop.width)) : 1;
        const crh = params.crop ? Math.max(0.05, Math.min(1 - cy, params.crop.height)) : 1;
        gl.uniform4f(uCrop, cx, cy, crw, crh);
        gl.uniform1f(uScale, params.scale ?? 1);
        gl.uniform1f(uRotation, ((params.rotationDeg ?? 0) * Math.PI) / 180);
        gl.uniform1f(uFlipX, params.flipX ? -1 : 1);
        gl.uniform1f(uFlipY, params.flipY ? -1 : 1);
        gl.uniform1f(uAspect, cw / ch);

        gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
        gl.bufferData(gl.ARRAY_BUFFER, posArray, gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(locPos);
        gl.vertexAttribPointer(locPos, 2, gl.FLOAT, false, 0, 0);

        gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
        gl.enableVertexAttribArray(locUv);
        gl.vertexAttribPointer(locUv, 2, gl.FLOAT, false, 0, 0);

        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        return true;
      } catch {
        return false;
      }
    },
    clear() {
      if (!gl || gl.isContextLost()) return;
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    },
    dispose() {
      if (!gl) return;
      gl.deleteTexture(tex);
      gl.deleteBuffer(posBuf);
      gl.deleteBuffer(uvBuf);
      gl.deleteProgram(prog);
      gl.deleteShader(vert);
      gl.deleteShader(frag);
    },
  };
}
