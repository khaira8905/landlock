import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { formatBytes, percentChange, sniffBytes, uniqueNames, replaceExtension } from '../src/lib/files';
import { planResize } from '../src/lib/image/resize';
import { encodeUnderSize } from '../src/lib/image/targetSize';
import { parsePageRanges, rangesToPages, formatPages } from '../src/lib/pdf/pageRanges';

const fixture = (name: string) => new Uint8Array(readFileSync(join(__dirname, 'fixtures', name)));

describe('file identification', () => {
  it.each([
    ['photo-gps.jpg', 'jpeg'],
    ['graphic-text.png', 'png'],
    ['photo-exif.webp', 'webp'],
    ['photo.heic', 'heic'],
    ['small.gif', 'gif'],
    ['five-pages.pdf', 'pdf'],
    ['notes.docx', 'docx'],
  ])('%s is %s', (name, kind) => {
    expect(sniffBytes(fixture(name).subarray(0, 512), name)).toBe(kind);
  });

  it('ignores a misleading extension', () => {
    expect(sniffBytes(fixture('photo-gps.jpg').subarray(0, 512), 'photo.png')).toBe('jpeg');
  });
});

describe('formatting', () => {
  it('formats sizes the way upload forms count them', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(100 * 1024)).toBe('100 KB');
    expect(formatBytes(1024 * 1024 * 2.25)).toBe('2.25 MB');
  });
  it('computes change', () => {
    expect(percentChange(1000, 400)).toBe(-60);
    expect(percentChange(0, 10)).toBe(0);
  });
  it('makes names unique and swaps extensions', () => {
    expect(uniqueNames(['a.jpg', 'a.jpg', 'A.jpg', 'b.jpg'])).toEqual(['a.jpg', 'a (2).jpg', 'A (3).jpg', 'b.jpg']);
    expect(uniqueNames(['a (2).jpg', 'a.jpg', 'a.jpg'])).toEqual(['a (2).jpg', 'a.jpg', 'a (3).jpg']);
    expect(replaceExtension('holiday.photo.heic', 'jpg')).toBe('holiday.photo.jpg');
  });
});

describe('resize planning', () => {
  it('crops to fill an exact size from the centre', () => {
    const p = planResize(4000, 3000, { mode: 'exact', width: 600, height: 600, fit: 'cover' });
    expect([p.canvasWidth, p.canvasHeight]).toEqual([600, 600]);
    expect([p.sx, p.sy, p.sw, p.sh]).toEqual([500, 0, 3000, 3000]);
    expect(p.padded).toBe(false);
  });
  it('fits inside an exact size with padding', () => {
    const p = planResize(4000, 2000, { mode: 'exact', width: 600, height: 600, fit: 'contain' });
    expect([p.dw, p.dh, p.dx, p.dy]).toEqual([600, 300, 0, 150]);
    expect(p.padded).toBe(true);
  });
  it('keeps proportions when only the width is given', () => {
    const p = planResize(3000, 2000, { mode: 'width', width: 1200 });
    expect([p.canvasWidth, p.canvasHeight]).toEqual([1200, 800]);
  });
  it('never enlarges in fit mode', () => {
    const p = planResize(800, 600, { mode: 'fit', maxWidth: 1920, maxHeight: 1080 });
    expect([p.canvasWidth, p.canvasHeight]).toEqual([800, 600]);
  });
  it('scales by percent', () => {
    const p = planResize(1001, 500, { mode: 'percent', percent: 50 });
    expect([p.canvasWidth, p.canvasHeight]).toEqual([501, 250]);
  });
  it('applies an extra shrink to the whole plan', () => {
    const p = planResize(1000, 1000, { mode: 'exact', width: 400, height: 200, fit: 'contain' }, 0.5);
    expect([p.canvasWidth, p.canvasHeight, p.dw, p.dh, p.dx]).toEqual([200, 100, 100, 100, 50]);
  });
  it('stays under the browser canvas limit', () => {
    const p = planResize(10000, 10000, { mode: 'percent', percent: 300 });
    expect(p.canvasWidth * p.canvasHeight).toBeLessThanOrEqual(16_777_216);
  });
});

describe('fitting under a size limit', () => {
  // A fake encoder: size grows with quality and with pixel count.
  const fake = (base: number) => async (scale: number, quality: number | undefined) => ({
    size: Math.round(base * scale * scale * (0.1 + (quality ?? 1))),
  });

  it('keeps full size and finds the highest quality that fits', async () => {
    const r = await encodeUnderSize(fake(100_000), { targetBytes: 60_000, lossy: true });
    expect(r.reached).toBe(true);
    expect(r.scale).toBe(1);
    expect(r.blob.size).toBeLessThanOrEqual(60_000);
    expect(r.quality!).toBeGreaterThan(0.45);
  });
  it('returns top quality immediately when it already fits', async () => {
    const r = await encodeUnderSize(fake(10_000), { targetBytes: 60_000, lossy: true, maxQuality: 0.9 });
    expect(r.quality).toBe(0.9);
    expect(r.attempts).toBe(1);
  });
  it('shrinks the image when even the lowest quality is too big', async () => {
    const r = await encodeUnderSize(fake(1_000_000), { targetBytes: 20_000, lossy: true });
    expect(r.reached).toBe(true);
    expect(r.scale).toBeLessThan(1);
    expect(r.blob.size).toBeLessThanOrEqual(20_000);
  });
  it('shrinks PNGs since they have no quality setting', async () => {
    const r = await encodeUnderSize(fake(500_000), { targetBytes: 100_000, lossy: false });
    expect(r.reached).toBe(true);
    expect(r.quality).toBeUndefined();
    expect(r.scale).toBeLessThan(1);
  });
  it('reports when the limit cannot be reached', async () => {
    const stubborn = async () => ({ size: 999_999 });
    const r = await encodeUnderSize(stubborn, { targetBytes: 10, lossy: true });
    expect(r.reached).toBe(false);
  });
});

describe('page ranges', () => {
  it('parses lists, ranges and open ends', () => {
    const r = parsePageRanges('1-3, 5, 8-', 10);
    expect(r).toEqual({
      ok: true,
      ranges: [
        { start: 1, end: 3 },
        { start: 5, end: 5 },
        { start: 8, end: 10 },
      ],
    });
    expect(parsePageRanges('-2', 10)).toEqual({ ok: true, ranges: [{ start: 1, end: 2 }] });
    expect(parsePageRanges('2 – 4', 10)).toEqual({ ok: true, ranges: [{ start: 2, end: 4 }] });
  });
  it('explains mistakes', () => {
    expect(parsePageRanges('', 3)).toMatchObject({ ok: false });
    expect(parsePageRanges('4', 3)).toMatchObject({ ok: false, error: expect.stringContaining('3 pages') });
    expect(parsePageRanges('5-2', 9)).toMatchObject({ ok: false, error: expect.stringContaining('2-5') });
    expect(parsePageRanges('abc', 9)).toMatchObject({ ok: false, error: expect.stringContaining('abc') });
    expect(parsePageRanges('0', 9)).toMatchObject({ ok: false });
  });
  it('expands and compresses page lists', () => {
    expect(
      rangesToPages([
        { start: 3, end: 5 },
        { start: 1, end: 1 },
      ]),
    ).toEqual([3, 4, 5, 1]);
    expect(formatPages([7, 1, 2, 3, 5, 8])).toBe('1-3, 5, 7-8');
  });
});
