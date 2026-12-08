/**
 * Finds the best-looking encoding that fits under a byte limit.
 *
 * Lossy formats (JPG, WebP): binary-search the quality setting at full size
 * first, because lowering quality keeps every pixel. Only if even the lowest
 * quality is too big do we shrink the dimensions and search again.
 * PNG has no quality setting, so it can only shrink.
 */

export type SizedEncoder<B extends { size: number }> = (scale: number, quality: number | undefined) => Promise<B>;

export interface TargetOptions {
  targetBytes: number;
  lossy: boolean;
  minQuality?: number;
  maxQuality?: number;
  /** Binary-search steps per scale. 7 steps resolves quality to under 1%. */
  iterations?: number;
  /** How many times we may shrink the image before giving up. */
  maxScaleSteps?: number;
  /** Never shrink below this fraction of the requested size. */
  minScale?: number;
}

export interface TargetResult<B> {
  blob: B;
  quality: number | undefined;
  scale: number;
  reached: boolean;
  attempts: number;
}

export async function encodeUnderSize<B extends { size: number }>(encode: SizedEncoder<B>, options: TargetOptions): Promise<TargetResult<B>> {
  const { targetBytes, lossy, minQuality = 0.05, maxQuality = 0.92, iterations = 7, maxScaleSteps = 10, minScale = 0.05 } = options;

  let scale = 1;
  let attempts = 0;
  let smallest: { blob: B; quality: number | undefined; scale: number } | null = null;
  const track = (blob: B, quality: number | undefined, s: number) => {
    attempts++;
    if (!smallest || blob.size < smallest.blob.size) smallest = { blob, quality, scale: s };
    return blob;
  };

  for (let step = 0; step <= maxScaleSteps; step++) {
    if (lossy) {
      const top = track(await encode(scale, maxQuality), maxQuality, scale);
      if (top.size <= targetBytes) return { blob: top, quality: maxQuality, scale, reached: true, attempts };

      const bottom = track(await encode(scale, minQuality), minQuality, scale);
      if (bottom.size <= targetBytes) {
        let lo = minQuality;
        let hi = maxQuality;
        let best = { blob: bottom, quality: minQuality };
        for (let i = 0; i < iterations; i++) {
          const mid = (lo + hi) / 2;
          const attempt = track(await encode(scale, mid), mid, scale);
          if (attempt.size <= targetBytes) {
            best = { blob: attempt, quality: mid };
            lo = mid;
          } else {
            hi = mid;
          }
        }
        return { blob: best.blob, quality: best.quality, scale, reached: true, attempts };
      }
      scale = nextScale(scale, bottom.size, targetBytes);
    } else {
      const attempt = track(await encode(scale, undefined), undefined, scale);
      if (attempt.size <= targetBytes) return { blob: attempt, quality: undefined, scale, reached: true, attempts };
      scale = nextScale(scale, attempt.size, targetBytes);
    }
    if (scale < minScale) break;
  }

  const s = smallest as { blob: B; quality: number | undefined; scale: number } | null;
  if (!s) throw new Error('No encoding attempts were made');
  return { blob: s.blob, quality: s.quality, scale: s.scale, reached: false, attempts };
}

/** File size grows roughly with pixel count, so shrink both sides by the square root of the overshoot. */
function nextScale(scale: number, size: number, target: number): number {
  const factor = Math.sqrt(target / size) * 0.95;
  return scale * Math.min(0.95, Math.max(0.3, factor));
}
