/**
 * 3D simplex noise, a line-for-line port of the GLSL version in relief.ts
 * (Ashima Arts / Stefan Gustavson, MIT). Keeping both in step means the
 * elevation readout matches the map that is drawn.
 */

// The GPU works in 32-bit floats; rounding the same way at these points keeps
// the hash (and so the landscape) identical to the shader's.
const f32 = Math.fround;
const INV289 = f32(1 / 289);
const mod289 = (x: number) => x - Math.floor(f32(x * INV289)) * 289;
const permute = (x: number) => mod289(f32((x * 34 + 1) * x));
const taylorInvSqrt = (r: number) => 1.79284291400159 - 0.85373472095314 * r;
const step = (edge: number, x: number) => (x < edge ? 0 : 1);

export function snoise(vx: number, vy: number, vz: number): number {
  const Cx = 1 / 6;
  const Cy = 1 / 3;
  const s = (vx + vy + vz) * Cy;
  let ix = Math.floor(vx + s);
  let iy = Math.floor(vy + s);
  let iz = Math.floor(vz + s);
  const t = (ix + iy + iz) * Cx;
  const x0x = vx - ix + t;
  const x0y = vy - iy + t;
  const x0z = vz - iz + t;

  // g = step(x0.yzx, x0.xyz); l = 1 - g
  const gx = step(x0y, x0x);
  const gy = step(x0z, x0y);
  const gz = step(x0x, x0z);
  const lx = 1 - gx;
  const ly = 1 - gy;
  const lz = 1 - gz;
  // i1 = min(g.xyz, l.zxy); i2 = max(g.xyz, l.zxy)
  const i1x = Math.min(gx, lz);
  const i1y = Math.min(gy, lx);
  const i1z = Math.min(gz, ly);
  const i2x = Math.max(gx, lz);
  const i2y = Math.max(gy, lx);
  const i2z = Math.max(gz, ly);

  const x1x = x0x - i1x + Cx;
  const x1y = x0y - i1y + Cx;
  const x1z = x0z - i1z + Cx;
  const x2x = x0x - i2x + Cy;
  const x2y = x0y - i2y + Cy;
  const x2z = x0z - i2z + Cy;
  const x3x = x0x - 0.5;
  const x3y = x0y - 0.5;
  const x3z = x0z - 0.5;

  ix = mod289(ix);
  iy = mod289(iy);
  iz = mod289(iz);
  const zs = [0, i1z, i2z, 1];
  const ys = [0, i1y, i2y, 1];
  const xs = [0, i1x, i2x, 1];
  const p = [0, 0, 0, 0];
  for (let k = 0; k < 4; k++) p[k] = permute(permute(permute(iz + zs[k]) + iy + ys[k]) + ix + xs[k]);

  const n_ = f32(0.142857142857); // 1/7
  // ns = n_ * D.wyz - D.xzx with D = (0, 0.5, 1, 2)
  const nsx = f32(n_ * 2);
  const nsy = f32(n_ * 0.5 - 1);
  const nsz = n_;
  const ns2 = f32(nsz * nsz);

  const gxv = [0, 0, 0, 0];
  const gyv = [0, 0, 0, 0];
  const gzv = [0, 0, 0, 0];
  for (let k = 0; k < 4; k++) {
    const j = p[k] - 49 * Math.floor(f32(p[k] * ns2));
    const x_ = Math.floor(f32(j * nsz));
    const y_ = Math.floor(j - 7 * x_);
    const x = x_ * nsx + nsy;
    const y = y_ * nsx + nsy;
    const h = 1 - Math.abs(x) - Math.abs(y);
    const sx = Math.floor(x) * 2 + 1;
    const sy = Math.floor(y) * 2 + 1;
    const sh = -step(h, 0);
    gxv[k] = x + sx * sh;
    gyv[k] = y + sy * sh;
    gzv[k] = h;
  }

  const xsv = [
    [x0x, x0y, x0z],
    [x1x, x1y, x1z],
    [x2x, x2y, x2z],
    [x3x, x3y, x3z],
  ];
  let total = 0;
  for (let k = 0; k < 4; k++) {
    const norm = taylorInvSqrt(gxv[k] * gxv[k] + gyv[k] * gyv[k] + gzv[k] * gzv[k]);
    const [ax, ay, az] = xsv[k];
    let m = Math.max(0.6 - (ax * ax + ay * ay + az * az), 0);
    m *= m;
    total += m * m * (gxv[k] * norm * ax + gyv[k] * norm * ay + gzv[k] * norm * az);
  }
  return 42 * total;
}

export interface Bump {
  /** Map position, in CSS pixels. */
  x: number;
  y: number;
  radius: number;
  height: number;
}

/** Noise frequency in cycles per map pixel. */
export const TERRAIN_FREQ = 1 / 680;

export function seedOffset(seed: number): [number, number] {
  return [((seed % 997) * 13.37) % 211, ((seed % 991) * 7.91) % 197];
}

/** The landscape's height at a map point: about -1 (valley) to 1 (peak). Mirrors height() in the shader. */
export function heightAt(x: number, y: number, time: number, seed: number, bumps: Bump[] = []): number {
  const [ox, oy] = seedOffset(seed);
  const qx = x * TERRAIN_FREQ + ox;
  const qy = y * TERRAIN_FREQ + oy;
  let h = 0.64 * snoise(qx, qy, time) + 0.26 * snoise(qx * 2.1 + 17.3, qy * 2.1 - 4.2, time * 1.4) + 0.1 * snoise(qx * 4.3 - 8.1, qy * 4.3 + 2.7, time * 1.9);
  for (const b of bumps) {
    const dx = x - b.x;
    const dy = y - b.y;
    h += b.height * Math.exp(-(dx * dx + dy * dy) / (2 * b.radius * b.radius));
  }
  return h;
}

/** Height to a believable elevation in metres for the readout and legend. */
export function toMetres(h: number): number {
  return Math.round((Math.max(-1, Math.min(1.4, h)) * 0.5 + 0.5) * 1400);
}
