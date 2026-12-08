/**
 * Draw → encode. Runs in a Web Worker (OffscreenCanvas) when the browser
 * allows it, otherwise on the main thread with a regular canvas.
 */
import { planResize, type DrawPlan, type ResizeSpec } from './resize';
import { encodeUnderSize } from './targetSize';

export type OutputType = 'image/jpeg' | 'image/png' | 'image/webp';

export interface ImageJobOptions {
  output: OutputType;
  /** 0–1, used by JPG and WebP. */
  quality: number;
  /** When set, pick the highest quality (then the largest size) that fits under this many bytes. */
  targetBytes?: number;
  resize: ResizeSpec;
  /** Fill for transparent areas in JPG output and for padding. 'transparent' keeps alpha in PNG/WebP. */
  background: string;
}

export interface ImageJobResult {
  blob: Blob;
  width: number;
  height: number;
  quality?: number;
  reachedTarget?: boolean;
  /** Below 1 when the image had to be made smaller to meet the size limit. */
  scaledBy?: number;
}

export type AnyCanvas = OffscreenCanvas | HTMLCanvasElement;
export type CanvasFactory = (width: number, height: number) => AnyCanvas;
type Ctx = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

export class UnsupportedOutputError extends Error {}

export function canvasToBlob(canvas: AnyCanvas, type: OutputType, quality?: number): Promise<Blob> {
  if ('convertToBlob' in canvas) return canvas.convertToBlob({ type, quality });
  return new Promise((resolve, reject) => {
    (canvas as HTMLCanvasElement).toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The browser could not encode this image.'))), type, quality);
  });
}

function context(canvas: AnyCanvas): Ctx {
  const ctx = canvas.getContext('2d', { alpha: true }) as Ctx | null;
  if (!ctx) throw new Error('The browser could not create a drawing surface.');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  return ctx;
}

/**
 * Large reductions in one drawImage call can look jagged, so halve the image
 * in steps until it is within 2× of the target, then do the final draw.
 */
function drawSmooth(ctx: Ctx, source: CanvasImageSource, plan: DrawPlan, makeCanvas: CanvasFactory): void {
  let src: CanvasImageSource = source;
  let sx = plan.sx;
  let sy = plan.sy;
  let sw = plan.sw;
  let sh = plan.sh;
  while (sw / 2 > plan.dw && sh / 2 > plan.dh) {
    const w = Math.max(1, Math.round(sw / 2));
    const h = Math.max(1, Math.round(sh / 2));
    const step = makeCanvas(w, h);
    context(step).drawImage(src, sx, sy, sw, sh, 0, 0, w, h);
    src = step as CanvasImageSource;
    sx = 0;
    sy = 0;
    sw = w;
    sh = h;
  }
  ctx.drawImage(src, sx, sy, sw, sh, plan.dx, plan.dy, plan.dw, plan.dh);
}

export function drawPlanned(bitmap: ImageBitmap, options: Pick<ImageJobOptions, 'output' | 'resize' | 'background'>, makeCanvas: CanvasFactory, extraScale = 1): AnyCanvas {
  const plan = planResize(bitmap.width, bitmap.height, options.resize, extraScale);
  const canvas = makeCanvas(plan.canvasWidth, plan.canvasHeight);
  const ctx = context(canvas);
  const transparentBg = options.background === 'transparent';
  if (options.output === 'image/jpeg' || (plan.padded && !transparentBg)) {
    ctx.fillStyle = transparentBg ? '#ffffff' : options.background;
    ctx.fillRect(0, 0, plan.canvasWidth, plan.canvasHeight);
  }
  drawSmooth(ctx, bitmap, plan, makeCanvas);
  return canvas;
}

export async function renderImage(bitmap: ImageBitmap, options: ImageJobOptions, makeCanvas: CanvasFactory): Promise<ImageJobResult> {
  const lossy = options.output !== 'image/png';
  const check = (blob: Blob) => {
    if (blob.type && blob.type !== options.output) {
      throw new UnsupportedOutputError(
        options.output === 'image/webp' ? "This browser can't save WebP images. Choose JPG or PNG, or use Chrome, Edge or Firefox." : `This browser can't save ${options.output} images.`,
      );
    }
    return blob;
  };

  if (!options.targetBytes) {
    const canvas = drawPlanned(bitmap, options, makeCanvas);
    const blob = check(await canvasToBlob(canvas, options.output, lossy ? options.quality : undefined));
    return { blob, width: canvas.width, height: canvas.height, quality: lossy ? options.quality : undefined };
  }

  // Size limit: reuse one drawing per scale while trying different qualities.
  let cached: { scale: number; canvas: AnyCanvas } | null = null;
  const encode = async (scale: number, quality: number | undefined) => {
    if (!cached || cached.scale !== scale) cached = { scale, canvas: drawPlanned(bitmap, options, makeCanvas, scale) };
    const blob = check(await canvasToBlob(cached.canvas, options.output, quality));
    return Object.assign(blob, { _w: cached.canvas.width, _h: cached.canvas.height });
  };
  const result = await encodeUnderSize(encode, {
    targetBytes: options.targetBytes,
    lossy,
    maxQuality: Math.max(0.05, Math.min(0.95, options.quality)),
  });
  const blob = result.blob as Blob & { _w: number; _h: number };
  return {
    blob: blob.slice(0, blob.size, blob.type),
    width: blob._w,
    height: blob._h,
    quality: result.quality,
    reachedTarget: result.reached,
    scaledBy: result.scale,
  };
}

/** True if any pixel is see-through. Checks a small copy, which is enough to catch it. */
export function hasTransparency(bitmap: ImageBitmap, makeCanvas: CanvasFactory): boolean {
  const scale = Math.min(1, 256 / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = makeCanvas(w, h);
  const ctx = context(canvas);
  ctx.drawImage(bitmap, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  for (let i = 3; i < data.length; i += 4) if (data[i] < 255) return true;
  return false;
}
