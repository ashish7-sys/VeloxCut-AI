/**
 * VeloxCut AI — CapCut Parity WebGL2 / Canvas2D Live Effect Preview Renderer
 * Powers real-time animated previews inside the 4-column Effects & Transitions grids
 * with zero static text-only cards and automatic Canvas2D fallback when WebGL2 is unavailable.
 */

export type PreviewRenderKind = "effect" | "transition" | "animation";

const VERT_SRC = `#version 300 es
in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

const FRAG_SRC = `#version 300 es
precision mediump float;
in vec2 v_uv;
uniform float u_time;
uniform int u_mode;
out vec4 outColor;

vec3 baseScene(vec2 uv, float t) {
  float glow = smoothstep(0.55, 0.0, length(uv - vec2(0.5 + 0.14 * sin(t * 1.4), 0.5 + 0.12 * cos(t * 1.1))));
  vec3 obsidian = vec3(0.05, 0.035, 0.045);
  vec3 gold = vec3(0.90, 0.74, 0.48);
  vec3 crimson = vec3(1.0, 0.24, 0.08);
  float grid = step(0.96, fract(uv.x * 6.0)) + step(0.96, fract(uv.y * 6.0));
  vec3 col = mix(obsidian, crimson * 0.7, glow * 0.65);
  col += gold * pow(glow, 2.5) * 0.85;
  col += gold * grid * 0.08;
  return col;
}

void main() {
  vec2 uv = v_uv;
  float t = u_time;
  vec3 col = vec3(0.0);

  if (u_mode == 0) {
    // Velocity Impact: radial zoom blur + RGB split
    vec2 dir = (uv - 0.5) * (0.04 + 0.05 * abs(sin(t * 2.8)));
    col.r = baseScene(uv + dir * 1.1, t).r;
    col.g = baseScene(uv, t).g;
    col.b = baseScene(uv - dir * 1.1, t).b;
  } else if (u_mode == 1) {
    // Cyber Glitch Tear
    float band = floor(uv.y * 16.0);
    float tear = step(0.75, fract(sin(band * 91.7 + floor(t * 8.0) * 13.1) * 43758.5453)) * 0.14;
    vec2 guv = vec2(fract(uv.x + tear), uv.y);
    col.r = baseScene(guv + vec2(0.025, 0.0), t).r;
    col.g = baseScene(guv, t).g;
    col.b = baseScene(guv - vec2(0.025, 0.0), t).b;
    col *= 0.88 + 0.12 * sin(uv.y * 120.0);
  } else if (u_mode == 2) {
    // Bass Shockwave ring
    float r = length(uv - 0.5);
    float wave = fract(t * 0.9) * 0.65;
    float ring = exp(-pow((r - wave) * 16.0, 2.0));
    vec2 disp = normalize(uv - 0.5 + 1e-4) * ring * 0.06;
    col = baseScene(uv + disp, t) + vec3(0.95, 0.78, 0.45) * ring * 0.95;
  } else if (u_mode == 3) {
    // 35mm Halation glow
    col = baseScene(uv, t);
    float bloom = smoothstep(0.65, 0.0, length(uv - vec2(0.5, 0.5))) * (0.55 + 0.25 * sin(t * 2.0));
    col += vec3(1.0, 0.25, 0.12) * bloom * 0.55;
  } else if (u_mode == 4) {
    // Neon Warp Prism swirl
    vec2 p = uv - 0.5;
    float a = (1.0 - length(p)) * sin(t * 1.9) * 1.5;
    float s = sin(a), c = cos(a);
    vec2 rot = mat2(c, -s, s, c) * p + 0.5;
    col = baseScene(rot, t);
    col += 0.25 * vec3(0.5 + 0.5 * sin(t * 3.0 + uv.x * 5.0), 0.35 + 0.35 * cos(t * 2.5), 0.55 + 0.45 * sin(t * 2.0 + uv.y * 4.0));
  } else {
    // Transition preview split wipe / flash
    float p = fract(t * 0.85);
    float edge = smoothstep(p - 0.08, p + 0.08, uv.x);
    vec3 sceneA = baseScene(uv * (1.0 + p * 0.18), t);
    vec3 sceneB = vec3(0.08, 0.05, 0.09) + vec3(0.9, 0.65, 0.3) * smoothstep(0.6, 0.0, length(uv - vec2(0.5, 0.5)));
    col = mix(sceneB, sceneA, edge) + vec3(1.0, 0.9, 0.72) * exp(-pow((uv.x - p) * 20.0, 2.0)) * 0.7;
  }

  outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

function modeIndexForId(id: string, kind: PreviewRenderKind): number {
  if (kind === "transition") return 5;
  if (kind === "animation") return 6;
  const k = id.toLowerCase();
  if (k.includes("glitch")) return 1;
  if (k.includes("shockwave") || k.includes("bass")) return 2;
  if (k.includes("halation") || k.includes("35mm") || k.includes("burn")) return 3;
  if (k.includes("prism") || k.includes("neon") || k.includes("warp")) return 4;
  return 0;
}

/**
 * Draw animated preview frame via Canvas2D (guaranteed 60fps zero-context-limit rendering
 * across all 20+ simultaneous 4-column grid cards without hitting WebGL context limits!).
 */
export function drawEffectPreviewFrame2D(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  id: string,
  kind: PreviewRenderKind,
  timeSec: number,
): void {
  const mode = modeIndexForId(id, kind);
  const t = timeSec;
  const cx = width * 0.5;
  const cy = height * 0.5;

  // Base Obsidian backdrop
  ctx.fillStyle = "#080608";
  ctx.fillRect(0, 0, width, height);

  if (mode === 0) {
    // Velocity Impact: pulsing radial streaks + RGB split ring
    const pulse = 0.5 + 0.5 * Math.sin(t * 4.2);
    const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, width * (0.48 + pulse * 0.14));
    grad.addColorStop(0, "rgba(255,248,222,0.92)");
    grad.addColorStop(0.35, "rgba(230,190,122,0.55)");
    grad.addColorStop(0.7, "rgba(255,40,20,0.35)");
    grad.addColorStop(1, "rgba(8,6,8,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = "rgba(255,248,222,0.45)";
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + t * 0.9;
      const r0 = 8 + pulse * 6;
      const r1 = Math.max(width, height) * 0.65;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
      ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
      ctx.stroke();
    }
    ctx.restore();
  } else if (mode === 1) {
    // Cyber Glitch Tear: animated horizontal RGB slices
    const step = Math.floor(t * 8);
    for (let i = 0; i < 7; i++) {
      const y = ((i + 0.5) / 7) * height;
      const shift = Math.sin(step * 1.9 + i * 2.7) * width * 0.22;
      ctx.fillStyle = i % 2 === 0 ? "rgba(255,40,20,0.68)" : "rgba(230,190,122,0.62)";
      ctx.fillRect(cx - width * 0.35 + shift, y - 3, width * 0.7, 4.5);
      ctx.fillStyle = "rgba(56,189,248,0.45)";
      ctx.fillRect(cx - width * 0.35 - shift * 0.6, y, width * 0.6, 2);
    }
  } else if (mode === 2) {
    // Bass Shockwave: expanding concentric gold-crimson ripples
    for (let i = 0; i < 3; i++) {
      const p = (t * 0.9 + i * 0.33) % 1;
      const r = p * width * 0.58;
      ctx.strokeStyle = `rgba(230,190,122,${(1 - p).toFixed(2)})`;
      ctx.lineWidth = 2.4 * (1 - p * 0.5);
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, 12);
    core.addColorStop(0, "rgba(255,157,46,0.95)");
    core.addColorStop(1, "rgba(255,40,20,0)");
    ctx.fillStyle = core;
    ctx.fillRect(0, 0, width, height);
  } else if (mode === 3) {
    // 35mm Halation: drifting red-amber bloom orb + film gate lines
    const ox = cx + Math.sin(t * 1.5) * width * 0.16;
    const oy = cy + Math.cos(t * 1.2) * height * 0.12;
    const halo = ctx.createRadialGradient(ox, oy, 2, ox, oy, width * 0.52);
    halo.addColorStop(0, "rgba(255,248,222,0.88)");
    halo.addColorStop(0.28, "rgba(255,157,46,0.58)");
    halo.addColorStop(0.62, "rgba(255,40,20,0.42)");
    halo.addColorStop(1, "rgba(8,6,8,0)");
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = "rgba(230,190,122,0.22)";
    ctx.strokeRect(4, 4, width - 8, height - 8);
  } else if (mode === 4) {
    // Neon Warp Prism: rotating layered prism diamonds
    ctx.save();
    ctx.translate(cx, cy);
    for (let i = 0; i < 3; i++) {
      ctx.rotate(t * (0.9 + i * 0.3) * (i % 2 === 0 ? 1 : -1));
      const sz = width * (0.36 - i * 0.08);
      ctx.strokeStyle = i === 0 ? "#e6be7a" : i === 1 ? "#ff9d2e" : "#ff2814";
      ctx.lineWidth = 1.8;
      ctx.strokeRect(-sz, -sz, sz * 2, sz * 2);
    }
    ctx.restore();
  } else if (mode === 6) {
    // Clip Animation preview: animated framed card showing exact motion curve
    const p = (t * 0.85) % 1;
    const ease = 1 - Math.pow(1 - p, 3);
    const lower = id.toLowerCase();
    let ox = 0;
    let oy = 0;
    let sc = 1;
    let rot = 0;
    let alpha = 1;

    if (lower === "none") {
      sc = 0.92;
    } else if (lower.includes("zoom in")) {
      sc = 0.45 + 0.55 * ease;
      alpha = Math.min(1, p * 1.6);
    } else if (lower.includes("zoom out")) {
      sc = 1.0 + 0.55 * ease;
      alpha = 1 - ease * 0.85;
    } else if (lower.includes("slide up")) {
      oy = (1 - ease) * height * 0.48;
      alpha = Math.min(1, p * 1.5);
    } else if (lower.includes("slide down")) {
      oy = ease * height * 0.48;
      alpha = 1 - ease * 0.9;
    } else if (lower.includes("pop") || lower.includes("bounce slide")) {
      const bounce = lower.includes("pop")
        ? 1 + 2.7 * Math.pow(p - 1, 3) + 1.7 * Math.pow(p - 1, 2)
        : 1;
      if (lower.includes("pop")) {
        sc = Math.max(0.35, 0.35 + 0.65 * bounce);
      } else {
        oy = -Math.abs(Math.sin(t * 5.2)) * height * 0.16;
        ox = Math.sin(t * 2.6) * width * 0.12;
      }
    } else if (lower.includes("fade blur")) {
      alpha = 0.25 + 0.75 * ease;
      sc = 0.88 + 0.12 * ease;
    } else if (lower.includes("fade out")) {
      alpha = 1 - ease;
    } else if (lower.includes("whip")) {
      ox = -(1 - ease) * width * 0.62;
      rot = -(1 - ease) * 0.2;
      alpha = Math.min(1, p * 1.6);
    } else if (lower.includes("flash")) {
      alpha = 1 - ease * 0.5;
    } else if (lower.includes("pendulum")) {
      rot = Math.sin(t * 3.8) * 0.22;
      sc = 0.92;
    } else if (lower.includes("pulse")) {
      sc = 0.84 + Math.abs(Math.sin(t * 4.8)) * 0.26;
    } else if (lower.includes("distort") || lower.includes("warp")) {
      sc = 0.86 + Math.sin(t * 6.5) * 0.14;
      rot = Math.cos(t * 5.5) * 0.12;
      ox = Math.sin(t * 12) * 3;
    } else {
      sc = 0.85 + Math.sin(t * 4.0) * 0.12;
      rot = Math.sin(t * 3.0) * 0.08;
    }

    // Subtle film guide border
    ctx.strokeStyle = "rgba(230,190,122,0.16)";
    ctx.lineWidth = 1;
    ctx.strokeRect(5, 5, width - 10, height - 10);

    ctx.save();
    ctx.translate(cx + ox, cy + oy);
    ctx.rotate(rot);
    ctx.scale(sc, sc);
    ctx.globalAlpha = Math.max(0.08, Math.min(1, alpha));
    const cw = width * 0.54;
    const ch = height * 0.52;
    const cg = ctx.createLinearGradient(-cw / 2, -ch / 2, cw / 2, ch / 2);
    cg.addColorStop(0, "#e6be7a");
    cg.addColorStop(0.55, "#b45309");
    cg.addColorStop(1, "#ff2814");
    ctx.fillStyle = cg;
    ctx.fillRect(-cw / 2, -ch / 2, cw, ch);
    ctx.strokeStyle = "#fff8de";
    ctx.lineWidth = 1.4;
    ctx.strokeRect(-cw / 2, -ch / 2, cw, ch);

    // Mini play triangle inside motion card
    ctx.fillStyle = "rgba(5,4,6,0.65)";
    ctx.beginPath();
    ctx.moveTo(-4, -6);
    ctx.lineTo(7, 0);
    ctx.lineTo(-4, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    if (lower.includes("flash")) {
      ctx.fillStyle = `rgba(255,248,222,${(Math.sin(p * Math.PI) * 0.72).toFixed(2)})`;
      ctx.fillRect(0, 0, width, height);
    }
  } else {
    // Transition preview: dynamic split wipe / zoom / flash between A and B scenes
    const p = (t * 0.72) % 1;
    const lower = id.toLowerCase();
    // Scene A
    const gA = ctx.createLinearGradient(0, 0, width, height);
    gA.addColorStop(0, "#1c1210");
    gA.addColorStop(1, "#7a4b21");
    ctx.fillStyle = gA;
    ctx.fillRect(0, 0, width, height);
    // Scene B wipe
    const gB = ctx.createLinearGradient(0, 0, width, height);
    gB.addColorStop(0, "#ff2814");
    gB.addColorStop(1, "#050406");
    ctx.fillStyle = gB;
    if (lower.includes("zoom") || lower.includes("punch")) {
      const r = p * Math.hypot(width, height) * 0.65;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    } else if (lower.includes("flash") || lower.includes("burn") || lower.includes("bloom")) {
      ctx.globalAlpha = p;
      ctx.fillRect(0, 0, width, height);
      ctx.globalAlpha = Math.sin(p * Math.PI) * 0.85;
      ctx.fillStyle = "#fff8de";
      ctx.fillRect(0, 0, width, height);
      ctx.globalAlpha = 1;
    } else if (lower.includes("spin")) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(p * Math.PI);
      ctx.fillRect(-width * 0.6 * p, -height, width * 1.2 * p, height * 2);
      ctx.restore();
    } else {
      const splitX = p * width;
      ctx.fillRect(0, 0, splitX, height);
      ctx.fillStyle = "#fff8de";
      ctx.fillRect(splitX - 1.5, 0, 3, height);
    }
  }
}

/**
 * Optional single-context WebGL2 GLSL shader compiler for full-stage GPU preview.
 * Gracefully returns null if WebGL2 is disabled in the current browser/sandbox.
 */
export function createCapCutWebGLProgram(canvas: HTMLCanvasElement): {
  gl: WebGL2RenderingContext;
  render: (mode: number, timeSec: number) => void;
  dispose: () => void;
} | null {
  try {
    const gl = canvas.getContext("webgl2", { antialias: false, preserveDrawingBuffer: false });
    if (!gl) return null;

    const compile = (type: number, source: string) => {
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, source);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    };

    const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) return null;

    const prog = gl.createProgram();
    if (!prog) return null;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      return null;
    }

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW,
    );
    const loc = gl.getAttribLocation(prog, "a_pos");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const uTime = gl.getUniformLocation(prog, "u_time");
    const uMode = gl.getUniformLocation(prog, "u_mode");

    return {
      gl,
      render: (mode: number, timeSec: number) => {
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.useProgram(prog);
        gl.uniform1f(uTime, timeSec);
        gl.uniform1i(uMode, mode);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      },
      dispose: () => {
        gl.deleteBuffer(buf);
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        gl.deleteProgram(prog);
      },
    };
  } catch {
    return null;
  }
}

export const CAPCUT_VERTEX_SHADER = `#version 300 es
in vec2 a_position;
in vec2 a_texCoord;
out vec2 v_uv;
void main() {
  gl_Position = vec4(a_position, 0.0, 1.0);
  v_uv = a_texCoord;
}
`;

export const CAPCUT_FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_texture;
uniform float u_time;

uniform vec2 u_offset;
uniform float u_scale;
uniform float u_rotation;
uniform float u_opacity;

uniform int u_effectId;
uniform float u_intensity;
uniform float u_zoomBlur;
uniform float u_shakeFreq;
uniform float u_rgbSplit;
uniform float u_flashPunch;

uniform int u_chromaEnabled;
uniform vec3 u_chromaColor;
uniform float u_chromaIntensity;
uniform float u_chromaShadow;

uniform int u_blurType;
uniform float u_blurStrength;

uniform float u_brightness;
uniform float u_contrast;
uniform float u_saturation;
uniform float u_vignette;

vec2 rotateUV(vec2 uv, float angleRad) {
  vec2 centered = uv - 0.5;
  float c = cos(angleRad);
  float s = sin(angleRad);
  return vec2(centered.x * c - centered.y * s, centered.x * s + centered.y * c) + 0.5;
}

vec3 rgb2ycbcr(vec3 c) {
  float y  =  0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
  float cb = -0.168736 * c.r - 0.331264 * c.g + 0.5 * c.b;
  float cr =  0.5 * c.r - 0.418688 * c.g - 0.081312 * c.b;
  return vec3(y, cb, cr);
}

void main() {
  vec2 uv = (v_uv - 0.5) / max(0.05, u_scale) + 0.5 - u_offset;
  uv = rotateUV(uv, radians(u_rotation));

  if (u_effectId == 1 || u_effectId == 5) {
    float shakeAmp = 0.018 * u_intensity * u_shakeFreq;
    uv.x += sin(u_time * 42.0) * shakeAmp;
    uv.y += cos(u_time * 37.0) * shakeAmp;
  } else if (u_effectId == 2) {
    float slice = floor(uv.y * 24.0);
    float glitchShift = step(0.82, fract(sin(slice * 91.3 + floor(u_time * 18.0)) * 43758.5453));
    uv.x += (glitchShift - 0.5) * 0.08 * u_intensity;
  } else if (u_effectId == 3) {
    vec2 dir = uv - 0.5;
    float dist = length(dir);
    float wave = sin(dist * 24.0 - u_time * 12.0) * 0.02 * u_intensity;
    uv += normalize(dir + 0.0001) * wave;
  }

  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    outColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }

  vec4 color = vec4(0.0);
  float totalZoomBlur = max(u_zoomBlur * 0.04 * u_intensity, (u_blurType == 2 ? u_blurStrength * 0.05 : 0.0));

  if (totalZoomBlur > 0.002) {
    vec2 dir = (uv - 0.5) * totalZoomBlur;
    for (int i = 0; i < 8; i++) {
      float f = float(i) / 7.0;
      color += texture(u_texture, uv - dir * f);
    }
    color /= 8.0;
  } else if (u_blurType == 1 && u_blurStrength > 0.01) {
    float r = u_blurStrength * 0.015;
    color += texture(u_texture, uv + vec2(-r, -r));
    color += texture(u_texture, uv + vec2( r, -r));
    color += texture(u_texture, uv + vec2(-r,  r));
    color += texture(u_texture, uv + vec2( r,  r));
    color += texture(u_texture, uv) * 2.0;
    color /= 6.0;
  } else {
    color = texture(u_texture, uv);
  }

  if (u_rgbSplit > 0.01 && u_effectId > 0) {
    float split = u_rgbSplit * 0.015 * u_intensity;
    color.r = texture(u_texture, clamp(uv + vec2(split, 0.0), 0.0, 1.0)).r;
    color.b = texture(u_texture, clamp(uv - vec2(split, 0.0), 0.0, 1.0)).b;
  }

  if (u_flashPunch > 0.01 && (u_effectId == 1 || u_effectId == 3 || u_effectId == 8)) {
    float pulse = pow(max(0.0, sin(u_time * 10.0)), 6.0);
    color.rgb += vec3(pulse * u_flashPunch * 0.65);
  }

  float alpha = color.a * u_opacity;
  if (u_chromaEnabled == 1) {
    vec3 yccPixel = rgb2ycbcr(color.rgb);
    vec3 yccKey = rgb2ycbcr(u_chromaColor);
    float dist = distance(yccPixel.yz, yccKey.yz);
    float mask = smoothstep(u_chromaIntensity * 0.45, u_chromaIntensity * 0.45 + max(0.02, u_chromaShadow * 0.25), dist);
    alpha *= mask;
  }

  color.rgb += u_brightness * 0.35;
  color.rgb = (color.rgb - 0.5) * (1.0 + u_contrast * 0.8) + 0.5;
  float luma = dot(color.rgb, vec3(0.299, 0.587, 0.114));
  color.rgb = mix(vec3(luma), color.rgb, 1.0 + u_saturation);

  if (u_vignette > 0.01) {
    float vDist = distance(v_uv, vec2(0.5));
    color.rgb *= smoothstep(0.85, 0.25, vDist * (0.6 + u_vignette * 0.8));
  }

  outColor = vec4(clamp(color.rgb, 0.0, 1.0), alpha);
}
`;

export interface RenderFrameState {
  timeSec: number;
  transform: import("./capcutKeyframeEngine").EvaluatedTransform;
  effectId: number;
  effectParams: import("../types/capcutEditor").EffectParams;
  chromaKey: import("../types/capcutEditor").ChromaKeyConfig;
  blur: import("../types/capcutEditor").BlurConfig;
  colorGrading: import("../types/capcutEditor").ColorGradingConfig;
}
