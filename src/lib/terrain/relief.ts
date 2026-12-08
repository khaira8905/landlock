/**
 * Shaded relief map in WebGL2: hypsometric colour bands, hillshading from a
 * movable light, contour lines (every fifth one heavier) and ripples where
 * files land. One full-screen triangle; all the work is in the fragment shader.
 *
 * Returns null from create() when WebGL2 isn't available, so callers can fall
 * back to the 2D contour drawing.
 */
import { CAMERA_F, MAX_PITCH } from './camera';
import { TERRAIN_FREQ, seedOffset, type Bump } from './noise';
import type { RGB, TerrainPalette } from './palette';

export const MAX_BUMPS = 8;
export const MAX_RIPPLES = 6;

export interface Ripple {
  /** Screen position in CSS pixels from the canvas's top-left. */
  x: number;
  y: number;
  /** Seconds since it started. */
  age: number;
}

export interface FrameState {
  time: number;
  seed: number;
  tilt: number;
  /** 0 = day palette, 1 = night palette. */
  night: number;
  light: [number, number, number];
  /** 0 = plain paper, 1 = full terrain. */
  strength: number;
  bumps: Bump[];
  ripples: Ripple[];
}

const VERTEX = `#version 300 es
in vec2 a_pos;
void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }
`;

const FRAGMENT = `#version 300 es
precision highp float;

uniform vec2 u_size;     // CSS pixels
uniform float u_dpr;
uniform float u_time;
uniform vec2 u_seed;
uniform float u_tilt;
uniform float u_night;
uniform vec3 u_light;
uniform float u_strength;
uniform vec4 u_bumps[${MAX_BUMPS}];
uniform int u_bumpCount;
uniform vec3 u_ripples[${MAX_RIPPLES}];
uniform int u_rippleCount;

uniform vec3 u_paper[2];
uniform vec3 u_tints[10];
uniform vec3 u_water[2];
uniform vec3 u_line[2];
uniform vec3 u_lineAlpha[2]; // normal, index, glow
uniform vec3 u_accent[2];
uniform vec2 u_shade[2];

out vec4 outColor;

vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}

float height(vec2 p) {
  vec2 q = p * ${TERRAIN_FREQ.toFixed(8)} + u_seed;
  float h = 0.64 * snoise(vec3(q, u_time))
          + 0.26 * snoise(vec3(q * 2.1 + vec2(17.3, -4.2), u_time * 1.4))
          + 0.10 * snoise(vec3(q * 4.3 + vec2(-8.1, 2.7), u_time * 1.9));
  for (int k = 0; k < ${MAX_BUMPS}; k++) {
    if (k >= u_bumpCount) break;
    vec4 b = u_bumps[k];
    vec2 d = p - b.xy;
    h += b.w * exp(-dot(d, d) / (2.0 * b.z * b.z));
  }
  return h;
}

vec3 ramp(int theme, float t) {
  int o = theme * 5;
  t = clamp(t, 0.0, 1.0) * 4.0;
  int k = int(min(floor(t), 3.0));
  return mix(u_tints[o + k], u_tints[o + k + 1], smoothstep(0.0, 1.0, t - float(k)));
}

vec3 shadeTheme(int theme, float h, float lit) {
  float hn = h * 0.5 + 0.5;
  vec3 land = ramp(theme, (hn - 0.18) / 0.72);
  float water = 1.0 - smoothstep(0.17, 0.2, hn);
  vec3 base = mix(land, u_water[theme], water);
  vec2 s = u_shade[theme];
  return base * (s.x + s.y * lit) * mix(1.0, 0.92, water);
}

void main() {
  vec2 css = vec2(gl_FragCoord.x, u_size.y * u_dpr - gl_FragCoord.y) / u_dpr; // top-left origin

  // Same maths as screenToMap() in camera.ts
  float pitch = ${MAX_PITCH.toFixed(4)} * u_tilt;
  float sp = sin(pitch), cp = cos(pitch);
  float F = ${CAMERA_F.toFixed(4)};
  float D = u_size.y * 0.5 / F;
  vec2 ndc = vec2(2.0 * css.x / u_size.x - 1.0, 1.0 - 2.0 * css.y / u_size.y);
  vec3 ray = vec3(ndc.x * (u_size.x / u_size.y) * F, sp + ndc.y * F * cp, -cp + ndc.y * F * sp);
  float t = -D * cp / min(ray.z, -1e-4);
  vec2 p = vec2(t * ray.x, -(-D * sp + t * ray.y));
  float depth = t * length(ray) / D;

  float h = height(p);

  // Hillshade from screen-space derivatives of the lifted surface.
  vec3 P = vec3(p.x, -p.y, h * 150.0);
  vec3 n = normalize(cross(dFdx(P), dFdy(P)));
  if (n.z < 0.0) n = -n;
  float lit = clamp(dot(n, normalize(u_light)), 0.0, 1.0);

  vec3 col = mix(shadeTheme(0, h, lit), shadeTheme(1, h, lit), u_night);

  // Contours: one every 0.1 of height, every fifth heavier.
  float level = h * 10.0;
  float w = fwidth(level);
  float d = abs(fract(level - 0.5) - 0.5);
  bool isIndex = mod(floor(level + 0.5), 5.0) == 0.0;
  float width = isIndex ? 1.6 : 0.9;
  float line = 1.0 - smoothstep(w * (width - 0.6), w * (width + 0.6), d);
  float fade = 1.0 - smoothstep(0.2, 0.5, w); // drop lines where they bunch up in the distance
  vec3 la0 = u_lineAlpha[0], la1 = u_lineAlpha[1];
  float alpha = mix(isIndex ? la0.y : la0.x, isIndex ? la1.y : la1.x, u_night);
  vec3 lineCol = mix(u_line[0], u_line[1], u_night);
  col = mix(col, lineCol, line * alpha * fade);
  float glow = mix(la0.z, la1.z, u_night);
  col += lineCol * glow * exp(-d / max(w * 3.5, 1e-3)) * fade * (isIndex ? 1.0 : 0.55);

  // Ripples from dropped files.
  vec3 accent = mix(u_accent[0], u_accent[1], u_night);
  for (int k = 0; k < ${MAX_RIPPLES}; k++) {
    if (k >= u_rippleCount) break;
    vec3 r = u_ripples[k];
    if (r.z < 0.0) continue;
    float radius = r.z * 230.0;
    float dist = length(css - r.xy);
    float ring = exp(-pow((dist - radius) / 5.0, 2.0)) * (1.0 - smoothstep(0.6, 2.2, r.z));
    col = mix(col, accent, ring * 0.85);
  }

  // Fade into the paper with distance, and by the strength setting.
  vec3 paper = mix(u_paper[0], u_paper[1], u_night);
  float haze = smoothstep(1.6, 4.2, depth);
  col = mix(paper, col, u_strength * (1.0 - haze));
  outColor = vec4(col, 1.0);
}
`;

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.warn('Relief shader failed to compile:', gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

const flat = (list: RGB[]) => new Float32Array(list.flat());

export class ReliefRenderer {
  private uniforms = new Map<string, WebGLUniformLocation | null>();
  private width = 0;
  private height = 0;
  private dpr = 1;

  private constructor(
    private gl: WebGL2RenderingContext,
    private program: WebGLProgram,
  ) {}

  static create(canvas: HTMLCanvasElement, day: TerrainPalette, night: TerrainPalette): ReliefRenderer | null {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'low-power' });
    if (!gl) return null;
    const vs = compile(gl, gl.VERTEX_SHADER, VERTEX);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
    if (!vs || !fs) return null;
    const program = gl.createProgram();
    if (!program) return null;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.warn('Relief shader failed to link:', gl.getProgramInfoLog(program));
      return null;
    }
    gl.useProgram(program);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(program, 'a_pos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const renderer = new ReliefRenderer(gl, program);
    renderer.setPalettes(day, night);
    return renderer;
  }

  private u(name: string): WebGLUniformLocation | null {
    if (!this.uniforms.has(name)) this.uniforms.set(name, this.gl.getUniformLocation(this.program, name));
    return this.uniforms.get(name)!;
  }

  setPalettes(day: TerrainPalette, night: TerrainPalette): void {
    const { gl } = this;
    gl.uniform3fv(this.u('u_paper'), flat([day.paper, night.paper]));
    gl.uniform3fv(this.u('u_tints'), flat([...day.tints, ...night.tints]));
    gl.uniform3fv(this.u('u_water'), flat([day.water, night.water]));
    gl.uniform3fv(this.u('u_line'), flat([day.line, night.line]));
    gl.uniform3fv(this.u('u_lineAlpha'), new Float32Array([day.lineAlpha, day.indexAlpha, day.glow, night.lineAlpha, night.indexAlpha, night.glow]));
    gl.uniform3fv(this.u('u_accent'), flat([day.accent, night.accent]));
    gl.uniform2fv(this.u('u_shade'), new Float32Array([...day.shade, ...night.shade]));
  }

  /** Size in CSS pixels. Renders at no more than 1.5 device pixels per CSS pixel and ~2.4 MP. */
  resize(width: number, height: number, devicePixelRatio: number): void {
    const area = width * height;
    this.dpr = Math.min(1.5, devicePixelRatio, Math.sqrt(2_400_000 / Math.max(1, area)));
    this.width = width;
    this.height = height;
    const canvas = this.gl.canvas as HTMLCanvasElement;
    canvas.width = Math.max(1, Math.round(width * this.dpr));
    canvas.height = Math.max(1, Math.round(height * this.dpr));
    this.gl.viewport(0, 0, canvas.width, canvas.height);
  }

  render(state: FrameState): void {
    const { gl } = this;
    if (!this.width || gl.isContextLost()) return;
    gl.uniform2f(this.u('u_size'), this.width, this.height);
    gl.uniform1f(this.u('u_dpr'), this.dpr);
    gl.uniform1f(this.u('u_time'), state.time);
    const [sx, sy] = seedOffset(state.seed);
    gl.uniform2f(this.u('u_seed'), sx, sy);
    gl.uniform1f(this.u('u_tilt'), state.tilt);
    gl.uniform1f(this.u('u_night'), state.night);
    gl.uniform3f(this.u('u_light'), ...state.light);
    gl.uniform1f(this.u('u_strength'), state.strength);

    const bumps = new Float32Array(MAX_BUMPS * 4);
    const nb = Math.min(MAX_BUMPS, state.bumps.length);
    for (let i = 0; i < nb; i++) bumps.set([state.bumps[i].x, state.bumps[i].y, state.bumps[i].radius, state.bumps[i].height], i * 4);
    gl.uniform4fv(this.u('u_bumps'), bumps);
    gl.uniform1i(this.u('u_bumpCount'), nb);

    const ripples = new Float32Array(MAX_RIPPLES * 3);
    const nr = Math.min(MAX_RIPPLES, state.ripples.length);
    for (let i = 0; i < nr; i++) ripples.set([state.ripples[i].x, state.ripples[i].y, state.ripples[i].age], i * 3);
    gl.uniform3fv(this.u('u_ripples'), ripples);
    gl.uniform1i(this.u('u_rippleCount'), nr);

    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  isLost(): boolean {
    return this.gl.isContextLost();
  }

  /** Frees the program. The context itself stays, so a remount on the same canvas can reuse it. */
  dispose(): void {
    this.gl.deleteProgram(this.program);
  }
}
