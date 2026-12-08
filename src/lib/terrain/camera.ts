/**
 * The tilted camera shared by the shader and the page: turns a point on the
 * screen into a point on the map, so the cursor ridge, dropped-file hills and
 * the coordinate readout land exactly under the pointer.
 */

/** tan(half the vertical field of view). */
export const CAMERA_F = 0.42;
/** Pitch at full tilt, in radians (0 = looking straight down). */
export const MAX_PITCH = 0.9;

export interface MapPoint {
  x: number;
  y: number;
  /** Distance from the camera, in units of the top-down distance. */
  depth: number;
}

/**
 * @param sx, sy  point in CSS pixels from the canvas's top-left corner
 * @param w, h    canvas size in CSS pixels
 * @param tilt    0 (top-down) to 1 (full tilt)
 */
export function screenToMap(sx: number, sy: number, w: number, h: number, tilt: number): MapPoint {
  const pitch = MAX_PITCH * tilt;
  const sp = Math.sin(pitch);
  const cp = Math.cos(pitch);
  const D = h / 2 / CAMERA_F;
  const nx = (2 * sx) / w - 1;
  const ny = 1 - (2 * sy) / h;
  const aspect = w / h;
  // camera at D*(0, -sin, cos), forward (0, sin, -cos), right (1,0,0), up (0, cos, sin)
  const rx = nx * aspect * CAMERA_F;
  const ry = sp + ny * CAMERA_F * cp;
  const rz = -cp + ny * CAMERA_F * sp;
  const cy = -D * sp;
  const cz = D * cp;
  const t = rz < -1e-4 ? -cz / rz : 1e6;
  // Map y grows upward in the shader; flip so it matches screen-down like the DOM.
  return { x: t * rx, y: -(cy + t * ry), depth: (t * Math.hypot(rx, ry, rz)) / D };
}
