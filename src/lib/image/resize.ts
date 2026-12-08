/**
 * Pure geometry for resizing. Given a source size and what the user asked
 * for, returns the output canvas size and where to draw the source on it.
 */

export type FitMode = 'cover' | 'contain' | 'stretch';

export type ResizeSpec =
  | { mode: 'none' }
  | { mode: 'exact'; width: number; height: number; fit: FitMode }
  | { mode: 'width'; width: number }
  | { mode: 'height'; height: number }
  | { mode: 'percent'; percent: number }
  | { mode: 'fit'; maxWidth: number; maxHeight: number };

export interface DrawPlan {
  canvasWidth: number;
  canvasHeight: number;
  /** Source rectangle to sample. */
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  /** Destination rectangle on the canvas. */
  dx: number;
  dy: number;
  dw: number;
  dh: number;
  /** True when part of the canvas is not covered by the image (needs a background). */
  padded: boolean;
}

/** Browsers refuse canvases much bigger than this (Safari caps area at 16,777,216 pixels). */
export const MAX_CANVAS_AREA = 16_777_216;
export const MAX_CANVAS_SIDE = 16_384;

function clampDimension(n: number): number {
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.min(MAX_CANVAS_SIDE, Math.round(n)));
}

/**
 * @param extraScale further shrink applied on top of the spec (used when
 *   squeezing an image under a file-size limit). 1 means none.
 */
export function planResize(srcWidth: number, srcHeight: number, spec: ResizeSpec, extraScale = 1): DrawPlan {
  const full = { sx: 0, sy: 0, sw: srcWidth, sh: srcHeight };
  let plan: DrawPlan;

  switch (spec.mode) {
    case 'exact': {
      const cw = clampDimension(spec.width);
      const ch = clampDimension(spec.height);
      if (spec.fit === 'stretch') {
        plan = { canvasWidth: cw, canvasHeight: ch, ...full, dx: 0, dy: 0, dw: cw, dh: ch, padded: false };
      } else if (spec.fit === 'cover') {
        // Crop the source to the target aspect ratio, centred.
        const targetRatio = cw / ch;
        const srcRatio = srcWidth / srcHeight;
        let sw = srcWidth;
        let sh = srcHeight;
        if (srcRatio > targetRatio) sw = srcHeight * targetRatio;
        else sh = srcWidth / targetRatio;
        plan = {
          canvasWidth: cw,
          canvasHeight: ch,
          sx: (srcWidth - sw) / 2,
          sy: (srcHeight - sh) / 2,
          sw,
          sh,
          dx: 0,
          dy: 0,
          dw: cw,
          dh: ch,
          padded: false,
        };
      } else {
        // Contain: scale the whole image to fit, centre it, pad the rest.
        const scale = Math.min(cw / srcWidth, ch / srcHeight);
        const dw = srcWidth * scale;
        const dh = srcHeight * scale;
        plan = {
          canvasWidth: cw,
          canvasHeight: ch,
          ...full,
          dx: (cw - dw) / 2,
          dy: (ch - dh) / 2,
          dw,
          dh,
          padded: Math.round(dw) < cw || Math.round(dh) < ch,
        };
      }
      break;
    }
    case 'width': {
      const cw = clampDimension(spec.width);
      const ch = clampDimension((srcHeight * cw) / srcWidth);
      plan = { canvasWidth: cw, canvasHeight: ch, ...full, dx: 0, dy: 0, dw: cw, dh: ch, padded: false };
      break;
    }
    case 'height': {
      const ch = clampDimension(spec.height);
      const cw = clampDimension((srcWidth * ch) / srcHeight);
      plan = { canvasWidth: cw, canvasHeight: ch, ...full, dx: 0, dy: 0, dw: cw, dh: ch, padded: false };
      break;
    }
    case 'percent': {
      const f = Math.max(0.01, spec.percent / 100);
      const cw = clampDimension(srcWidth * f);
      const ch = clampDimension(srcHeight * f);
      plan = { canvasWidth: cw, canvasHeight: ch, ...full, dx: 0, dy: 0, dw: cw, dh: ch, padded: false };
      break;
    }
    case 'fit': {
      // Shrink to fit inside the box; never enlarge.
      const scale = Math.min(1, spec.maxWidth / srcWidth, spec.maxHeight / srcHeight);
      const cw = clampDimension(srcWidth * scale);
      const ch = clampDimension(srcHeight * scale);
      plan = { canvasWidth: cw, canvasHeight: ch, ...full, dx: 0, dy: 0, dw: cw, dh: ch, padded: false };
      break;
    }
    default: {
      const cw = clampDimension(srcWidth);
      const ch = clampDimension(srcHeight);
      plan = { canvasWidth: cw, canvasHeight: ch, ...full, dx: 0, dy: 0, dw: cw, dh: ch, padded: false };
    }
  }

  // Apply any extra shrink, and keep the canvas inside what browsers can allocate.
  const area = plan.canvasWidth * plan.canvasHeight * extraScale * extraScale;
  const limit = area > MAX_CANVAS_AREA ? Math.sqrt(MAX_CANVAS_AREA / area) : 1;
  const s = extraScale * limit;
  if (s !== 1) {
    const canvasWidth = clampDimension(plan.canvasWidth * s);
    const canvasHeight = clampDimension(plan.canvasHeight * s);
    const kx = canvasWidth / plan.canvasWidth;
    const ky = canvasHeight / plan.canvasHeight;
    plan = {
      ...plan,
      canvasWidth,
      canvasHeight,
      dx: plan.dx * kx,
      dy: plan.dy * ky,
      dw: plan.dw * kx,
      dh: plan.dh * ky,
    };
  }
  return plan;
}

export function describeResize(spec: ResizeSpec): string {
  switch (spec.mode) {
    case 'exact':
      return `${spec.width} × ${spec.height} px`;
    case 'width':
      return `${spec.width} px wide`;
    case 'height':
      return `${spec.height} px tall`;
    case 'percent':
      return `${spec.percent}%`;
    case 'fit':
      return `within ${spec.maxWidth} × ${spec.maxHeight} px`;
    default:
      return 'original size';
  }
}
