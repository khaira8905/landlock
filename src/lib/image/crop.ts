/**
 * Geometry for the crop and rotate tool. Everything here is plain numbers so
 * it can be tested without a browser.
 *
 * The crop rectangle lives in "oriented" space: the image after it has been
 * rotated and flipped, in source pixels.
 */

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Size {
  w: number;
  h: number;
}

export type Rotation = 0 | 90 | 180 | 270;
export type Handle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

export interface Orientation {
  rotation: Rotation;
  flipH: boolean;
  flipV: boolean;
}

/** A 2D affine matrix in canvas order: x' = a·x + c·y + e, y' = b·x + d·y + f. */
export type Matrix = [a: number, b: number, c: number, d: number, e: number, f: number];

export const MIN_CROP = 16;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function orientedSize(w: number, h: number, rotation: Rotation): Size {
  return rotation === 90 || rotation === 270 ? { w: h, h: w } : { w, h };
}

export function rotateBy(rotation: Rotation, quarterTurns: number): Rotation {
  return ((((rotation + quarterTurns * 90) % 360) + 360) % 360) as Rotation;
}

export function applyMatrix(m: Matrix, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

/** Returns the matrix that applies `first`, then `then`. */
export function compose(then: Matrix, first: Matrix): Matrix {
  const [a1, b1, c1, d1, e1, f1] = first;
  const [a2, b2, c2, d2, e2, f2] = then;
  return [a2 * a1 + c2 * b1, b2 * a1 + d2 * b1, a2 * c1 + c2 * d1, b2 * c1 + d2 * d1, a2 * e1 + c2 * f1 + e2, b2 * e1 + d2 * f1 + f2];
}

/** Maps source pixels (w × h) into oriented space: rotate clockwise, then flip. */
export function orientMatrix(w: number, h: number, o: Orientation): Matrix {
  let m: Matrix;
  switch (o.rotation) {
    case 90:
      m = [0, 1, -1, 0, h, 0];
      break;
    case 180:
      m = [-1, 0, 0, -1, w, h];
      break;
    case 270:
      m = [0, -1, 1, 0, 0, w];
      break;
    default:
      m = [1, 0, 0, 1, 0, 0];
  }
  const size = orientedSize(w, h, o.rotation);
  if (o.flipH) m = compose([-1, 0, 0, 1, size.w, 0], m);
  if (o.flipV) m = compose([1, 0, 0, -1, 0, size.h], m);
  return m;
}

/**
 * The full matrix for drawing the source bitmap at (0, 0) onto an output
 * canvas of `out` size, so that `crop` (in oriented space) fills it.
 */
export function outputMatrix(source: Size, o: Orientation, crop: Rect, out: Size): Matrix {
  const toCrop: Matrix = [out.w / crop.w, 0, 0, out.h / crop.h, (-crop.x * out.w) / crop.w, (-crop.y * out.h) / crop.h];
  return compose(toCrop, orientMatrix(source.w, source.h, o));
}

/** The largest centred rectangle of the given aspect (width / height) inside the bounds. */
export function initialCrop(bounds: Size, aspect: number | null): Rect {
  if (!aspect) return { x: 0, y: 0, w: bounds.w, h: bounds.h };
  let w = bounds.w;
  let h = w / aspect;
  if (h > bounds.h) {
    h = bounds.h;
    w = h * aspect;
  }
  return { x: (bounds.w - w) / 2, y: (bounds.h - h) / 2, w, h };
}

/** Keeps a rectangle inside the bounds by moving it, shrinking only if it is too big. */
export function clampRect(r: Rect, bounds: Size): Rect {
  const w = Math.min(r.w, bounds.w);
  const h = Math.min(r.h, bounds.h);
  return { x: clamp(r.x, 0, bounds.w - w), y: clamp(r.y, 0, bounds.h - h), w, h };
}

export function moveCrop(r: Rect, dx: number, dy: number, bounds: Size): Rect {
  return clampRect({ ...r, x: r.x + dx, y: r.y + dy }, bounds);
}

/**
 * Gives a rectangle a new aspect while keeping its centre and roughly its
 * area, then fits it inside the bounds.
 */
export function fitAspect(r: Rect, aspect: number | null, bounds: Size): Rect {
  if (!aspect) return clampRect(r, bounds);
  const area = Math.max(r.w * r.h, MIN_CROP * MIN_CROP * aspect);
  let w = Math.sqrt(area * aspect);
  let h = w / aspect;
  const scale = Math.min(1, bounds.w / w, bounds.h / h);
  w *= scale;
  h *= scale;
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  return clampRect({ x: cx - w / 2, y: cy - h / 2, w, h }, bounds);
}

/**
 * Drags one handle by (dx, dy). The opposite edge or corner stays put. With an
 * aspect, edge handles grow the other dimension evenly about the centre.
 */
export function resizeCrop(r: Rect, handle: Handle, dx: number, dy: number, bounds: Size, aspect: number | null, min = MIN_CROP): Rect {
  const west = handle.includes('w');
  const east = handle.includes('e');
  const north = handle.includes('n');
  const south = handle.includes('s');
  let left = r.x;
  let right = r.x + r.w;
  let top = r.y;
  let bottom = r.y + r.h;

  if (!aspect) {
    if (west) left = clamp(left + dx, 0, right - min);
    if (east) right = clamp(right + dx, left + min, bounds.w);
    if (north) top = clamp(top + dy, 0, bottom - min);
    if (south) bottom = clamp(bottom + dy, top + min, bounds.h);
    return { x: left, y: top, w: right - left, h: bottom - top };
  }

  const minW = Math.max(min, min * aspect);
  const horizontal = west || east;
  const vertical = north || south;

  if (horizontal && vertical) {
    // Corner: follow whichever axis the pointer moved further, measured in width.
    const propW = r.w + (east ? dx : -dx);
    const propH = r.h + (south ? dy : -dy);
    let w = Math.max(propW, propH * aspect, minW);
    const maxW = Math.min(east ? bounds.w - left : right, (south ? bounds.h - top : bottom) * aspect);
    w = Math.min(w, maxW);
    const h = w / aspect;
    const x = east ? left : right - w;
    const y = south ? top : bottom - h;
    return { x, y, w, h };
  }

  if (horizontal) {
    const cy = r.y + r.h / 2;
    const maxH = 2 * Math.min(cy, bounds.h - cy);
    let w = r.w + (east ? dx : -dx);
    w = clamp(w, minW, Math.min(east ? bounds.w - left : right, maxH * aspect));
    const h = w / aspect;
    return { x: east ? left : right - w, y: cy - h / 2, w, h };
  }

  const cx = r.x + r.w / 2;
  const maxW = 2 * Math.min(cx, bounds.w - cx);
  let h = r.h + (south ? dy : -dy);
  h = clamp(h, minW / aspect, Math.min(south ? bounds.h - top : bottom, maxW / aspect));
  const w = h * aspect;
  return { x: cx - w / 2, y: south ? top : bottom - h, w, h };
}

/** Where a crop rectangle goes when the image turns a quarter clockwise (+1) or anticlockwise (-1). */
export function rotateRect(r: Rect, bounds: Size, quarterTurns: 1 | -1): Rect {
  if (quarterTurns === 1) return { x: bounds.h - (r.y + r.h), y: r.x, w: r.h, h: r.w };
  return { x: r.y, y: bounds.w - (r.x + r.w), w: r.h, h: r.w };
}

export function flipRect(r: Rect, bounds: Size, axis: 'h' | 'v'): Rect {
  return axis === 'h' ? { ...r, x: bounds.w - r.x - r.w } : { ...r, y: bounds.h - r.y - r.h };
}

/** Whole pixels, still inside the bounds and at least 1 px. */
export function roundRect(r: Rect, bounds: Size): Rect {
  const x = clamp(Math.round(r.x), 0, bounds.w - 1);
  const y = clamp(Math.round(r.y), 0, bounds.h - 1);
  const w = clamp(Math.round(r.w), 1, bounds.w - x);
  const h = clamp(Math.round(r.h), 1, bounds.h - y);
  return { x, y, w, h };
}

/** Very large crops are scaled down so phones can still encode them. */
export const MAX_OUTPUT_PIXELS = 40_000_000;

export function outputSize(crop: Rect, exact?: Size): Size {
  if (exact) return exact;
  const w = Math.round(crop.w);
  const h = Math.round(crop.h);
  const scale = Math.min(1, Math.sqrt(MAX_OUTPUT_PIXELS / (w * h)));
  if (scale === 1) return { w: Math.max(1, w), h: Math.max(1, h) };
  return { w: Math.max(1, Math.floor(w * scale)), h: Math.max(1, Math.floor(h * scale)) };
}

export interface CropPreset {
  id: string;
  label: string;
  /** Width / height, or null for free cropping. */
  aspect: number | null;
  /** A note shown under the presets. */
  note?: string;
  /** Pixel size the preset can export at exactly. */
  exact?: Size;
  /** Whether a portrait/landscape switch makes sense. */
  turnable?: boolean;
}

export const CROP_PRESETS: CropPreset[] = [
  { id: 'free', label: 'Free', aspect: null },
  { id: 'square', label: '1:1', aspect: 1 },
  { id: '4-5', label: '4:5', aspect: 4 / 5, turnable: true },
  { id: '16-9', label: '16:9', aspect: 16 / 9, turnable: true },
  {
    id: 'passport',
    label: 'Passport',
    aspect: 35 / 45,
    note: '35 × 45 mm, used for UK and EU passports among others. US passports use 2 × 2 inches instead, so check the rules for your application.',
    exact: { w: 413, h: 531 },
  },
];

/** Ratio text for a rectangle, simplified when it is close to a common one. */
export function describeAspect(w: number, h: number): string {
  const r = w / h;
  const known: [number, string][] = [
    [1, '1:1'],
    [4 / 5, '4:5'],
    [5 / 4, '5:4'],
    [16 / 9, '16:9'],
    [9 / 16, '9:16'],
    [3 / 2, '3:2'],
    [2 / 3, '2:3'],
    [4 / 3, '4:3'],
    [3 / 4, '3:4'],
    [35 / 45, '7:9'],
  ];
  for (const [v, label] of known) if (Math.abs(r - v) / v < 0.01) return label;
  return `${r.toFixed(2)}:1`;
}
