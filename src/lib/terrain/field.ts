/**
 * A slowly shifting height field drawn as contour lines, like a topographic
 * map. Bumps (the cursor, a dropped file) raise hills that the lines bend
 * around. Every fifth line is an "index contour", drawn heavier, as on
 * printed survey maps.
 */
import { contours } from 'd3-contour';
import { createNoise3D } from 'simplex-noise';

export interface Bump {
  x: number;
  y: number;
  radius: number;
  height: number;
}

export interface TerrainColors {
  line: string;
  index: string;
}

/** Small deterministic PRNG so each page gets the same landscape every visit. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const LEVELS = Array.from({ length: 26 }, (_, i) => -1.05 + i * 0.1);
const MARGIN = 2; // grid cells drawn beyond each edge so border closures stay off-screen

export class TerrainField {
  private noise: (x: number, y: number, z: number) => number;
  private width = 0;
  private height = 0;
  private cell = 14;
  private cols = 0;
  private rows = 0;
  private values: number[] = [];
  private generator = contours();
  /** Noise frequency in cycles per CSS pixel. */
  private freq = 1 / 560;

  constructor(seed = 7) {
    this.noise = createNoise3D(mulberry32(seed));
  }

  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    // Coarser grid on small screens keeps phones cool.
    this.cell = width < 700 ? 16 : 13;
    this.freq = 1 / Math.max(380, Math.min(640, width * 0.42));
    this.cols = Math.ceil(width / this.cell) + MARGIN * 2 + 1;
    this.rows = Math.ceil(height / this.cell) + MARGIN * 2 + 1;
    this.values = new Array(this.cols * this.rows).fill(0);
    this.generator = contours().size([this.cols, this.rows]).thresholds(LEVELS).smooth(true);
  }

  private sample(t: number, bumps: Bump[]): void {
    const { cols, rows, cell, freq, values } = this;
    for (let j = 0; j < rows; j++) {
      const py = (j - MARGIN) * cell;
      for (let i = 0; i < cols; i++) {
        const px = (i - MARGIN) * cell;
        const x = px * freq;
        const y = py * freq;
        let h = 0.64 * this.noise(x, y, t) + 0.26 * this.noise(x * 2.1 + 17.3, y * 2.1 - 4.2, t * 1.4) + 0.1 * this.noise(x * 4.3 - 8.1, y * 4.3 + 2.7, t * 1.9);
        for (const b of bumps) {
          if (b.height === 0) continue;
          const dx = px - b.x;
          const dy = py - b.y;
          h += b.height * Math.exp(-(dx * dx + dy * dy) / (2 * b.radius * b.radius));
        }
        values[j * cols + i] = h;
      }
    }
  }

  draw(ctx: CanvasRenderingContext2D, t: number, bumps: Bump[], colors: TerrainColors, dpr: number): void {
    if (!this.cols) return;
    this.sample(t, bumps);
    const layers = this.generator(this.values);
    const { cell } = this;
    const offset = -MARGIN * cell;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    for (let k = 0; k < layers.length; k++) {
      const isIndex = k % 5 === 0;
      ctx.beginPath();
      for (const polygon of layers[k].coordinates) {
        for (const ring of polygon) traceRing(ctx, ring as [number, number][], cell, offset);
      }
      ctx.strokeStyle = isIndex ? colors.index : colors.line;
      ctx.lineWidth = isIndex ? 1.35 : 0.85;
      ctx.stroke();
    }
  }
}

/** Draws a closed ring as a smooth curve through the midpoints of its segments. */
function traceRing(ctx: CanvasRenderingContext2D, ring: [number, number][], cell: number, offset: number): void {
  const n = ring.length - 1; // last point repeats the first
  if (n < 3) return;
  const px = (i: number) => ring[i % n][0] * cell + offset;
  const py = (i: number) => ring[i % n][1] * cell + offset;
  ctx.moveTo((px(0) + px(1)) / 2, (py(0) + py(1)) / 2);
  for (let i = 1; i <= n; i++) {
    ctx.quadraticCurveTo(px(i), py(i), (px(i) + px(i + 1)) / 2, (py(i) + py(i + 1)) / 2);
  }
  ctx.closePath();
}

/** Stable small number from a string, for giving each page its own landscape. */
export function seedFrom(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}
