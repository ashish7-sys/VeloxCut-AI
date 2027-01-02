export interface FilterParams {
  brightness: number; // -1.0 to 1.0 (default 0)
  contrast: number; // 0.0 to 2.0 (default 1)
  saturation: number; // 0.0 to 2.0 (default 1)
  exposure: number; // -1.0 to 1.0 (default 0)
  opacity: number; // 0.0 to 1.0 (default 1)
  vignette: number; // 0.0 to 1.0 (default 0)
  chromaKeyEnabled: boolean;
  chromaKeyColor: [number, number, number]; // normalized RGB [0..1]
  chromaSimilarity: number; // 0.0 to 1.0
  chromaSmoothness: number; // 0.0 to 1.0
}

export const DEFAULT_FILTERS: FilterParams = {
  brightness: 0,
  contrast: 1,
  saturation: 1,
  exposure: 0,
  opacity: 1,
  vignette: 0,
  chromaKeyEnabled: false,
  chromaKeyColor: [0, 1, 0],
  chromaSimilarity: 0.32,
  chromaSmoothness: 0.12,
};

const VERTEX_SHADER = `#version 300 es
in vec2 a_pos;
in vec2 a_texCoord;
out vec2 v_texCoord;
void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
  v_texCoord = a_texCoord;
}`;

const FRAGMENT_SHADER = `#version 300 es
precision mediump float;
in vec2 v_texCoord;
out vec4 outColor;

uniform sampler2D u_texture;
uniform float u_brightness;
uniform float u_contrast;
uniform float u_saturation;
uniform float u_exposure;
uniform float u_opacity;
uniform float u_vignette;
uniform int u_chromaEnabled;
uniform vec3 u_chromaColor;
uniform float u_chromaSim;
uniform float u_chromaSmooth;
uniform int u_fastDraft;

void main() {
  vec4 tex = texture(u_texture, v_texCoord);
  if (u_fastDraft == 1) {
    outColor = vec4(tex.rgb, tex.a * u_opacity);
    return;
  }

  vec3 color = tex.rgb * pow(2.0, u_exposure);
  color += u_brightness;
  color = (color - 0.5) * u_contrast + 0.5;

  float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color = mix(vec3(luma), color, u_saturation);

  if (u_vignette > 0.001) {
    float dist = distance(v_texCoord, vec2(0.5));
    color *= smoothstep(0.85, 0.85 - u_vignette * 0.65, dist);
  }

  float alpha = tex.a * u_opacity;
  if (u_chromaEnabled == 1) {
    float diff = distance(tex.rgb, u_chromaColor);
    float mask = smoothstep(u_chromaSim, u_chromaSim + max(0.01, u_chromaSmooth), diff);
    alpha *= mask;
  }

  outColor = vec4(clamp(color, 0.0, 1.0), alpha);
}`;

export function computeAdaptiveProxySize(
  targetWidth: number,
  targetHeight: number,
  isPreviewMode = true,
  maxPreviewDim = 720,
): { width: number; height: number } {
  let w = Math.max(2, targetWidth);
  let h = Math.max(2, targetHeight);
  if (isPreviewMode) {
    const scale = Math.min(1, maxPreviewDim / Math.max(w, h));
    w = Math.max(2, Math.round((w * scale) / 2) * 2);
    h = Math.max(2, Math.round((h * scale) / 2) * 2);
  } else {
    w = Math.max(2, Math.round(w / 2) * 2);
    h = Math.max(2, Math.round(h / 2) * 2);
  }
  return { width: w, height: h };
}

export class GpuPreviewRenderer {
  private gl: WebGL2RenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private texture: WebGLTexture | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private canvas: HTMLCanvasElement | OffscreenCanvas;

  constructor(canvas: HTMLCanvasElement | OffscreenCanvas) {
    this.canvas = canvas;
    this.initWebGL();
  }

  private initWebGL(): void {
    const gl = this.canvas.getContext("webgl2", {
      alpha: true,
      antialias: false,
      depth: false,
      powerPreference: "high-performance",
      preserveDrawingBuffer: false,
    }) as WebGL2RenderingContext | null;

    if (!gl) return;
    this.gl = gl;

    const vs = this.compile(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
    const fs = this.compile(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    if (!vs || !fs) return;

    const prog = gl.createProgram()!;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    this.program = prog;

    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);

    const quad = new Float32Array([
      -1, -1, 0, 1,
      1, -1, 1, 1,
      -1, 1, 0, 0,
      1, 1, 1, 0,
    ]);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);

    const posLoc = gl.getAttribLocation(prog, "a_pos");
    const texLoc = gl.getAttribLocation(prog, "a_texCoord");
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(texLoc);
    gl.vertexAttribPointer(texLoc, 2, gl.FLOAT, false, 16, 8);

    this.texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  }

  private compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.error("Shader error:", gl.getShaderInfoLog(shader));
      return null;
    }
    return shader;
  }

  /**
   * Adaptive proxy scaling: keeps editing preview fast (max 720p),
   * while export uses full target width & height.
   */
  resize(targetWidth: number, targetHeight: number, isPreviewMode = true): void {
    const { width: w, height: h } = computeAdaptiveProxySize(
      targetWidth,
      targetHeight,
      isPreviewMode,
      720,
    );
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.gl?.viewport(0, 0, w, h);
  }

  renderFrame(
    source: TexImageSource,
    filters: FilterParams = DEFAULT_FILTERS,
    fastDraft = false,
  ): void {
    const gl = this.gl;
    if (!gl || !this.program || !this.texture) return;

    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);

    gl.uniform1f(gl.getUniformLocation(this.program, "u_brightness"), filters.brightness);
    gl.uniform1f(gl.getUniformLocation(this.program, "u_contrast"), filters.contrast);
    gl.uniform1f(gl.getUniformLocation(this.program, "u_saturation"), filters.saturation);
    gl.uniform1f(gl.getUniformLocation(this.program, "u_exposure"), filters.exposure);
    gl.uniform1f(gl.getUniformLocation(this.program, "u_opacity"), filters.opacity);
    gl.uniform1f(gl.getUniformLocation(this.program, "u_vignette"), filters.vignette);
    gl.uniform1i(gl.getUniformLocation(this.program, "u_chromaEnabled"), filters.chromaKeyEnabled ? 1 : 0);
    gl.uniform3fv(gl.getUniformLocation(this.program, "u_chromaColor"), filters.chromaKeyColor);
    gl.uniform1f(gl.getUniformLocation(this.program, "u_chromaSim"), filters.chromaSimilarity);
    gl.uniform1f(gl.getUniformLocation(this.program, "u_chromaSmooth"), filters.chromaSmoothness);
    gl.uniform1i(gl.getUniformLocation(this.program, "u_fastDraft"), fastDraft ? 1 : 0);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  destroy(): void {
    const gl = this.gl;
    if (!gl) return;
    if (this.texture) gl.deleteTexture(this.texture);
    if (this.program) gl.deleteProgram(this.program);
    if (this.vao) gl.deleteVertexArray(this.vao);
    this.gl = null;
  }
}
