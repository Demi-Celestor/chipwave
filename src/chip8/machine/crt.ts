/**
 * CHIPWAVE — WebGL CRT post-processing pass.
 *
 * Takes the 64x32 offscreen canvas (the true framebuffer, palette applied)
 * as a texture and renders it through a fragment shader: barrel curvature,
 * scanlines aligned to the emulated pixel grid, phosphor bloom, vignette,
 * chromatic aberration and film grain — each with its own intensity.
 *
 * Effects are pure presentation: they read a copy of the framebuffer and
 * never touch emulator state. If WebGL is unavailable, the component falls
 * back to nearest-neighbour Canvas 2D scaling (PURIST path) and the app
 * stays fully playable.
 */

export interface CrtParams {
  /** 0..1 */
  scanline: number;
  bloom: number;
  curvature: number;
  vignette: number;
  aberration: number;
  grain: number;
}

export const DEFAULT_CRT: CrtParams = {
  scanline: 0.5,
  bloom: 0.35,
  curvature: 0.28,
  vignette: 0.4,
  aberration: 0.25,
  grain: 0.15,
};

const VERT = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAG = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uScreen;     // 64 x 32
uniform float uScan, uBloom, uCurve, uVig, uAber, uGrain, uTime;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

vec2 curve(vec2 uv) {
  uv = uv * 2.0 - 1.0;
  vec2 offset = abs(uv.yx) / vec2(5.0, 3.5);
  uv += uv * offset * offset * uCurve * 1.6;
  return uv * 0.5 + 0.5;
}

void main() {
  vec2 uv = curve(vUv);

  // chromatic aberration: radial R/B split
  vec2 cc = uv - 0.5;
  vec2 off = cc * uAber * 0.0035;
  vec3 col;
  col.r = texture2D(uTex, uv + off).r;
  col.g = texture2D(uTex, uv).g;
  col.b = texture2D(uTex, uv - off).b;

  // phosphor bloom: soft diagonal taps, one emulated pixel away
  if (uBloom > 0.001) {
    vec2 px = 1.0 / uScreen;
    vec3 glow = vec3(0.0);
    glow += texture2D(uTex, uv + vec2( px.x,  px.y) * 0.9).rgb;
    glow += texture2D(uTex, uv + vec2(-px.x,  px.y) * 0.9).rgb;
    glow += texture2D(uTex, uv + vec2( px.x, -px.y) * 0.9).rgb;
    glow += texture2D(uTex, uv + vec2(-px.x, -px.y) * 0.9).rgb;
    col += glow * 0.25 * uBloom * 1.6;
  }

  // scanlines: aligned to the 32 emulated rows
  float rowPhase = fract(uv.y * uScreen.y);
  float scan = 1.0 - uScan * pow(abs(rowPhase - 0.5) * 2.0, 1.6) * 0.85;
  col *= scan;

  // outside the tube → black (curvature crop)
  vec2 edge = step(vec2(0.0), uv) * step(uv, vec2(1.0));
  col *= edge.x * edge.y;

  // vignette
  float vig = 1.0 - uVig * smoothstep(0.35, 0.95, length(cc) * 1.15);
  col *= vig;

  // grain
  if (uGrain > 0.001) {
    float g = hash(uv * vec2(1287.0, 917.0) + fract(uTime)) - 0.5;
    col += g * uGrain * 0.11;
  }

  gl_FragColor = vec4(col, 1.0);
}
`;

export class CrtPost {
  private gl: WebGLRenderingContext;
  private program: WebGLProgram;
  private tex: WebGLTexture;
  private quad: WebGLBuffer;
  private uniforms: Record<string, WebGLUniformLocation | null> = {};
  private lastSourceKey = "";

  private constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl", {
      antialias: false,
      alpha: false,
      preserveDrawingBuffer: false,
    });
    if (!gl) throw new Error("WebGL unavailable");
    this.gl = gl;

    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        throw new Error("shader: " + gl.getShaderInfoLog(sh));
      }
      return sh;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error("link: " + gl.getProgramInfoLog(prog));
    }
    this.program = prog;
    gl.useProgram(prog);

    this.quad = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "aPos");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    this.tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    for (const name of ["uTex", "uScreen", "uScan", "uBloom", "uCurve", "uVig", "uAber", "uGrain", "uTime"]) {
      this.uniforms[name] = gl.getUniformLocation(prog, name);
    }
    gl.uniform2f(this.uniforms["uScreen"], 64, 32);
  }

  static isSupported(): boolean {
    try {
      const test = document.createElement("canvas");
      return !!test.getContext("webgl");
    } catch {
      return false;
    }
  }

  static create(canvas: HTMLCanvasElement): CrtPost | null {
    try {
      return new CrtPost(canvas);
    } catch {
      return null;
    }
  }

  /** Resize the GL viewport to the CSS box × devicePixelRatio. */
  resize(cssW: number, cssH: number): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(2, Math.round(cssW * dpr));
    const h = Math.max(2, Math.round(cssH * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.gl.viewport(0, 0, w, h);
  }

  render(source: HTMLCanvasElement, p: CrtParams, timeSec: number): void {
    const gl = this.gl;
    // (re)upload the 64x32 source only when it actually changed identity
    const key = (source as HTMLCanvasElement & { __cwVersion?: number }).__cwVersion ?? 0;
    const stamp = source.width + ":" + source.height + ":" + key;
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    void this.lastSourceKey; void stamp;
    gl.useProgram(this.program);
    gl.uniform1f(this.uniforms["uScan"], p.scanline);
    gl.uniform1f(this.uniforms["uBloom"], p.bloom);
    gl.uniform1f(this.uniforms["uCurve"], p.curvature);
    gl.uniform1f(this.uniforms["uVig"], p.vignette);
    gl.uniform1f(this.uniforms["uAber"], p.aberration);
    gl.uniform1f(this.uniforms["uGrain"], p.grain);
    gl.uniform1f(this.uniforms["uTime"], timeSec);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  dispose(): void {
    const gl = this.gl;
    gl.deleteTexture(this.tex);
    gl.deleteBuffer(this.quad);
    gl.deleteProgram(this.program);
  }
}
