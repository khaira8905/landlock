import { describe, expect, it } from 'vitest';
import { screenToMap } from '../src/lib/terrain/camera';
import { heightAt, snoise, toMetres } from '../src/lib/terrain/noise';

describe('terrain camera', () => {
  it('looking straight down, the screen centre is the map origin and pixels are map pixels', () => {
    const c = screenToMap(400, 300, 800, 600, 0);
    expect(c.x).toBeCloseTo(0, 6);
    expect(c.y).toBeCloseTo(0, 6);
    const corner = screenToMap(0, 0, 800, 600, 0);
    expect(corner.x).toBeCloseTo(-400, 4);
    expect(corner.y).toBeCloseTo(-300, 4);
  });

  it('tilted, the top of the screen reaches further into the map than the bottom', () => {
    const top = screenToMap(400, 0, 800, 600, 1);
    const bottom = screenToMap(400, 600, 800, 600, 1);
    expect(-top.y).toBeGreaterThan(300);
    expect(top.depth).toBeGreaterThan(bottom.depth);
  });
});

describe('terrain noise', () => {
  it('is deterministic and stays in range', () => {
    let min = Infinity;
    let max = -Infinity;
    for (let i = 0; i < 2000; i++) {
      const v = snoise(i * 0.137, i * 0.071, i * 0.013);
      min = Math.min(min, v);
      max = Math.max(max, v);
    }
    expect(min).toBeGreaterThan(-1.01);
    expect(max).toBeLessThan(1.01);
    expect(max - min).toBeGreaterThan(1);
    expect(snoise(1.5, 2.5, 3.5)).toBe(snoise(1.5, 2.5, 3.5));
  });

  it('a bump raises the ground under it', () => {
    const flat = heightAt(10, 20, 1, 7);
    const raised = heightAt(10, 20, 1, 7, [{ x: 10, y: 20, radius: 100, height: 0.5 }]);
    expect(raised - flat).toBeCloseTo(0.5, 6);
  });

  it('turns heights into elevations from 0 m upward', () => {
    expect(toMetres(-1)).toBe(0);
    expect(toMetres(0)).toBe(700);
    expect(toMetres(1)).toBe(1400);
  });
});
