import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import exifr from 'exifr';
import { stripMetadataLossless, readJpegOrientation } from '../src/lib/image/metadata';
import { orientationOnlyExif, orientationFromTiff } from '../src/lib/image/metadata/jpeg';

const fixture = (name: string) => new Uint8Array(readFileSync(join(__dirname, 'fixtures', name)));
const text = (bytes: Uint8Array) => Buffer.from(bytes).toString('latin1');

/** The JPEG scan data (after the first SOS header) must be untouched. */
function scanData(bytes: Uint8Array): Uint8Array {
  for (let i = 2; i < bytes.length - 1; i++) {
    if (bytes[i] === 0xff && bytes[i + 1] === 0xda) return bytes.subarray(i);
  }
  throw new Error('no SOS');
}

describe('JPG metadata removal', () => {
  it('removes GPS, camera, XMP and comments without touching image data', async () => {
    const original = fixture('photo-gps.jpg');
    const before = await exifr.parse(Buffer.from(original), { gps: true, xmp: true });
    expect(before.latitude).toBeCloseTo(48.8583, 3);
    expect(before.Make).toBe('SampleCam');

    const result = stripMetadataLossless(original)!;
    expect(result.removed).toEqual(expect.arrayContaining(['EXIF (camera, date, location)', 'XMP (editing history, author)', 'Comments']));
    const after = await exifr.parse(Buffer.from(result.bytes), { gps: true, xmp: true, iptc: true });
    expect(after).toBeUndefined();
    expect(text(result.bytes)).not.toContain('SampleCam');
    expect(text(result.bytes)).not.toContain('Sample Author');
    expect(text(result.bytes)).not.toContain('Sample comment');
    expect(Buffer.from(scanData(result.bytes)).equals(Buffer.from(scanData(original)))).toBe(true);
    expect(result.bytes.length).toBeLessThan(original.length);
  });

  it('keeps only the orientation of a sideways photo', async () => {
    const original = fixture('photo-rotated.jpg');
    expect(readJpegOrientation(original)).toBe(6);
    const result = stripMetadataLossless(original)!;
    expect(result.orientation).toBe(6);
    const after = await exifr.parse(Buffer.from(result.bytes), { gps: true, tiff: true });
    expect(after).toEqual({ Orientation: 'Rotate 90 CW' });
    expect(readJpegOrientation(result.bytes)).toBe(6);
  });

  it('builds a valid orientation-only EXIF block', () => {
    const seg = orientationOnlyExif(8);
    expect(seg.length).toBe(36);
    expect((seg[2] << 8) | seg[3]).toBe(34);
    expect(orientationFromTiff(seg.subarray(10))).toBe(8);
  });

  it('returns null for formats that need re-encoding', () => {
    expect(stripMetadataLossless(new Uint8Array([1, 2, 3, 4]))).toBeNull();
  });
});

describe('PNG metadata removal', () => {
  it('drops text, EXIF and time chunks and keeps image chunks', async () => {
    const original = fixture('graphic-text.png');
    expect(text(original)).toContain('Sample Author');
    const result = stripMetadataLossless(original)!;
    const out = text(result.bytes);
    for (const chunk of ['tEXt', 'iTXt', 'zTXt', 'eXIf', 'tIME']) expect(out).not.toContain(chunk);
    expect(out).not.toContain('Sample Author');
    expect(out).toContain('IHDR');
    expect(out).toContain('IDAT');
    expect(out.endsWith('IEND\xaeB`\x82')).toBe(true);
    expect(result.removed).toContain('Text notes (author, software, comments)');
    // ihdr is the PNG's own header (size, bit depth), not metadata.
    expect(await exifr.parse(Buffer.from(result.bytes), { gps: true, ihdr: false })).toBeUndefined();
  });
});

describe('WebP metadata removal', () => {
  it('drops EXIF and XMP chunks and clears their header flags', () => {
    const original = fixture('photo-exif.webp');
    const result = stripMetadataLossless(original)!;
    const out = result.bytes;
    expect(text(out)).not.toContain('EXIF');
    expect(text(out)).not.toContain('XMP ');
    expect(text(out)).not.toContain('SampleCam');
    const view = new DataView(out.buffer, out.byteOffset, out.byteLength);
    expect(view.getUint32(4, true)).toBe(out.length - 8);
    const vp8x = text(out).indexOf('VP8X');
    expect(vp8x).toBe(12);
    expect(out[vp8x + 8] & 0x0c).toBe(0);
    expect(result.removed).toEqual(expect.arrayContaining(['EXIF (camera, date, location)', 'XMP (editing history, author)']));
  });
});

describe('reading WebP metadata', () => {
  it('finds the camera and author in a WebP, which exifr cannot read directly', async () => {
    const { readMetadata } = await import('../src/lib/image/metadata');
    const report = await readMetadata(new Blob([fixture('photo-exif.webp')]));
    const fields = Object.fromEntries(report.groups.flatMap((g) => g.fields.map((f) => [f.label, f.value])));
    expect(fields.Make).toBe('SampleCam');
    expect(fields.Author).toBe('Sample Author');
    expect(report.total).toBeGreaterThan(3);
  });

  it('finds nothing in a cleaned WebP', async () => {
    const { readMetadata } = await import('../src/lib/image/metadata');
    const cleaned = stripMetadataLossless(fixture('photo-exif.webp'))!.bytes;
    const report = await readMetadata(new Blob([new Uint8Array(cleaned)]));
    expect(report.total).toBe(0);
  });
});
