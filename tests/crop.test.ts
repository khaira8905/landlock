import { describe, expect, it } from 'vitest';
import {
  applyMatrix,
  describeAspect,
  fitAspect,
  flipRect,
  initialCrop,
  moveCrop,
  orientMatrix,
  orientedSize,
  outputMatrix,
  outputSize,
  resizeCrop,
  rotateBy,
  rotateRect,
  roundRect,
  type Rect,
} from '../src/lib/image/crop';

const bounds = { w: 1000, h: 600 };
const close = (r: Rect, e: Rect) => {
  expect(r.x).toBeCloseTo(e.x, 6);
  expect(r.y).toBeCloseTo(e.y, 6);
  expect(r.w).toBeCloseTo(e.w, 6);
  expect(r.h).toBeCloseTo(e.h, 6);
};

describe('orientation', () => {
  it('swaps sides for quarter turns and wraps rotation', () => {
    expect(orientedSize(400, 300, 90)).toEqual({ w: 300, h: 400 });
    expect(orientedSize(400, 300, 180)).toEqual({ w: 400, h: 300 });
    expect(rotateBy(0, -1)).toBe(270);
    expect(rotateBy(270, 1)).toBe(0);
    expect(rotateBy(90, 6)).toBe(270);
  });

  it('maps every source corner onto an oriented corner', () => {
    const w = 400;
    const h = 300;
    for (const rotation of [0, 90, 180, 270] as const) {
      for (const flipH of [false, true]) {
        for (const flipV of [false, true]) {
          const m = orientMatrix(w, h, { rotation, flipH, flipV });
          const size = orientedSize(w, h, rotation);
          const corners = [
            [0, 0],
            [w, 0],
            [0, h],
            [w, h],
          ].map(([x, y]) =>
            applyMatrix(m, x, y)
              .map((v) => Math.round(v) + 0)
              .join(','),
          );
          expect(new Set(corners)).toEqual(new Set(['0,0', `${size.w},0`, `0,${size.h}`, `${size.w},${size.h}`]));
        }
      }
    }
  });

  it('turns clockwise: the top-left source corner ends up top-right', () => {
    const m = orientMatrix(400, 300, { rotation: 90, flipH: false, flipV: false });
    expect(applyMatrix(m, 0, 0)).toEqual([300, 0]);
    const flipped = orientMatrix(400, 300, { rotation: 0, flipH: true, flipV: false });
    expect(applyMatrix(flipped, 0, 0)).toEqual([400, 0]);
  });

  it('the output matrix sends the crop corners to the canvas corners', () => {
    const o = { rotation: 90 as const, flipH: true, flipV: false };
    const crop = { x: 50, y: 100, w: 200, h: 100 };
    const out = { w: 400, h: 200 };
    const m = outputMatrix({ w: 400, h: 300 }, o, crop, out);
    const orient = orientMatrix(400, 300, o);
    // Find the source point that lands on the crop's top-left in oriented space, by inverting the 2x2.
    const [a, b, c, d, e, f] = orient;
    const det = a * d - b * c;
    const toSource = (X: number, Y: number) => [(d * (X - e) - c * (Y - f)) / det, (-b * (X - e) + a * (Y - f)) / det];
    const [sx, sy] = toSource(crop.x, crop.y);
    const [ox, oy] = applyMatrix(m, sx, sy);
    expect(ox).toBeCloseTo(0, 6);
    expect(oy).toBeCloseTo(0, 6);
    const [sx2, sy2] = toSource(crop.x + crop.w, crop.y + crop.h);
    const [ox2, oy2] = applyMatrix(m, sx2, sy2);
    expect(ox2).toBeCloseTo(400, 6);
    expect(oy2).toBeCloseTo(200, 6);
  });
});

describe('crop rectangle', () => {
  it('starts as the largest centred rectangle of the aspect', () => {
    close(initialCrop(bounds, null), { x: 0, y: 0, w: 1000, h: 600 });
    close(initialCrop(bounds, 1), { x: 200, y: 0, w: 600, h: 600 });
    close(initialCrop(bounds, 16 / 9), { x: 0, y: (600 - 562.5) / 2, w: 1000, h: 562.5 });
  });

  it('moves but never leaves the image', () => {
    const r = { x: 100, y: 100, w: 200, h: 200 };
    expect(moveCrop(r, -500, 50, bounds)).toEqual({ x: 0, y: 150, w: 200, h: 200 });
    expect(moveCrop(r, 5000, 5000, bounds)).toEqual({ x: 800, y: 400, w: 200, h: 200 });
  });

  it('free resize moves only the dragged edges and keeps a minimum size', () => {
    const r = { x: 100, y: 100, w: 200, h: 200 };
    expect(resizeCrop(r, 'se', 50, -20, bounds, null)).toEqual({ x: 100, y: 100, w: 250, h: 180 });
    expect(resizeCrop(r, 'w', 500, 0, bounds, null)).toEqual({ x: 284, y: 100, w: 16, h: 200 });
    expect(resizeCrop(r, 'n', 0, -500, bounds, null)).toEqual({ x: 100, y: 0, w: 200, h: 300 });
  });

  it('keeps the aspect from corners, anchoring the opposite corner', () => {
    const r = { x: 100, y: 100, w: 200, h: 100 };
    const out = resizeCrop(r, 'nw', -40, 0, bounds, 2);
    expect(out.w / out.h).toBeCloseTo(2, 9);
    expect(out.x + out.w).toBeCloseTo(300, 9);
    expect(out.y + out.h).toBeCloseTo(200, 9);
    expect(out.w).toBeCloseTo(240, 9);
  });

  it('stops an aspect corner at the image edge', () => {
    const r = { x: 600, y: 300, w: 200, h: 200 };
    const out = resizeCrop(r, 'se', 1000, 1000, bounds, 1);
    expect(out).toEqual({ x: 600, y: 300, w: 300, h: 300 });
  });

  it('grows the other side evenly from an edge handle with an aspect', () => {
    const r = { x: 400, y: 250, w: 100, h: 100 };
    const out = resizeCrop(r, 'e', 100, 0, bounds, 1);
    close(out, { x: 400, y: 200, w: 200, h: 200 });
    // Limited by the vertical room around the centre (300 above, 300 below).
    const big = resizeCrop(r, 'e', 5000, 0, bounds, 1);
    expect(big.h).toBeLessThanOrEqual(600);
    expect(big.y).toBeGreaterThanOrEqual(0);
    expect(big.x + big.w).toBeLessThanOrEqual(1000);
  });

  it('fits a new aspect around the same centre', () => {
    const r = { x: 400, y: 200, w: 200, h: 200 };
    const out = fitAspect(r, 16 / 9, bounds);
    expect(out.w / out.h).toBeCloseTo(16 / 9, 9);
    expect(out.x + out.w / 2).toBeCloseTo(500, 6);
    expect(out.y + out.h / 2).toBeCloseTo(300, 6);
    const huge = fitAspect({ x: 0, y: 0, w: 1000, h: 600 }, 1, bounds);
    close(huge, { x: 200, y: 0, w: 600, h: 600 });
  });

  it('follows the image when it is turned or flipped', () => {
    const r = { x: 100, y: 50, w: 200, h: 100 };
    const turned = rotateRect(r, bounds, 1);
    expect(turned).toEqual({ x: 600 - 150, y: 100, w: 100, h: 200 });
    expect(rotateRect(turned, { w: 600, h: 1000 }, -1)).toEqual(r);
    expect(flipRect(r, bounds, 'h')).toEqual({ x: 700, y: 50, w: 200, h: 100 });
    expect(flipRect(r, bounds, 'v')).toEqual({ x: 100, y: 450, w: 200, h: 100 });
  });

  it('rounds to whole pixels inside the image', () => {
    expect(roundRect({ x: 999.6, y: -0.2, w: 10, h: 700 }, bounds)).toEqual({ x: 999, y: 0, w: 1, h: 600 });
  });
});

describe('output', () => {
  it('uses the crop size, an exact preset size, or scales very large crops down', () => {
    expect(outputSize({ x: 0, y: 0, w: 300.4, h: 199.6 })).toEqual({ w: 300, h: 200 });
    expect(outputSize({ x: 0, y: 0, w: 900, h: 1100 }, { w: 413, h: 531 })).toEqual({ w: 413, h: 531 });
    const big = outputSize({ x: 0, y: 0, w: 10000, h: 8000 });
    expect(big.w * big.h).toBeLessThanOrEqual(40_000_000);
    expect(big.w / big.h).toBeCloseTo(1.25, 2);
  });

  it('names common ratios', () => {
    expect(describeAspect(1920, 1080)).toBe('16:9');
    expect(describeAspect(413, 531)).toBe('7:9');
    expect(describeAspect(1000, 600)).toBe('1.67:1');
  });
});
