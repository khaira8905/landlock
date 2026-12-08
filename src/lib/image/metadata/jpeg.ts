/**
 * Removes metadata from a JPEG without re-encoding it, so image quality is
 * untouched. The pixels stay byte-for-byte identical.
 *
 * Removed: EXIF (camera, date, GPS location), XMP, IPTC/Photoshop data,
 * comments, extra embedded images (MPF depth maps, gain maps) and anything
 * after the end-of-image marker.
 * Kept: JFIF header, ICC colour profile, Adobe colour-transform marker, and
 * the orientation flag (rewritten as a tiny EXIF block holding nothing else),
 * so the photo is not shown sideways.
 */

export interface StripResult {
  bytes: Uint8Array;
  /** Plain-language names of what was taken out. */
  removed: string[];
  /** EXIF orientation (1–8) found in the original, 1 if none. */
  orientation: number;
}

const SOI = 0xd8;
const EOI = 0xd9;
const SOS = 0xda;
const APP0 = 0xe0;
const APP1 = 0xe1;
const APP2 = 0xe2;
const APP14 = 0xee;
const COM = 0xfe;

function startsWith(bytes: Uint8Array, offset: number, text: string): boolean {
  if (offset + text.length > bytes.length) return false;
  for (let i = 0; i < text.length; i++) {
    if (bytes[offset + i] !== text.charCodeAt(i)) return false;
  }
  return true;
}

export function isJpeg(bytes: Uint8Array): boolean {
  return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === SOI && bytes[2] === 0xff;
}

/** Reads the Orientation tag (0x0112) from an EXIF TIFF block. Returns 1 when absent or unreadable. */
export function orientationFromTiff(tiff: Uint8Array): number {
  if (tiff.length < 8) return 1;
  const little = tiff[0] === 0x49 && tiff[1] === 0x49;
  const big = tiff[0] === 0x4d && tiff[1] === 0x4d;
  if (!little && !big) return 1;
  const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength);
  const u16 = (o: number) => view.getUint16(o, little);
  const u32 = (o: number) => view.getUint32(o, little);
  const ifd = u32(4);
  if (ifd + 2 > tiff.length) return 1;
  const count = u16(ifd);
  for (let i = 0; i < count; i++) {
    const entry = ifd + 2 + i * 12;
    if (entry + 12 > tiff.length) break;
    if (u16(entry) === 0x0112) {
      const value = u16(entry + 8);
      return value >= 1 && value <= 8 ? value : 1;
    }
  }
  return 1;
}

/** A minimal APP1 segment holding only the orientation tag (34 bytes). */
export function orientationOnlyExif(orientation: number): Uint8Array {
  return new Uint8Array([
    0xff,
    APP1,
    0x00,
    0x22, // marker, length 34
    0x45,
    0x78,
    0x69,
    0x66,
    0x00,
    0x00, // "Exif\0\0"
    0x4d,
    0x4d,
    0x00,
    0x2a,
    0x00,
    0x00,
    0x00,
    0x08, // big-endian TIFF header, IFD0 at 8
    0x00,
    0x01, // one entry
    0x01,
    0x12,
    0x00,
    0x03,
    0x00,
    0x00,
    0x00,
    0x01, // Orientation, SHORT, count 1
    0x00,
    orientation & 0xff,
    0x00,
    0x00, // value
    0x00,
    0x00,
    0x00,
    0x00, // no next IFD
  ]);
}

export function readJpegOrientation(bytes: Uint8Array): number {
  return walkJpeg(bytes).orientation;
}

export function stripJpeg(bytes: Uint8Array): StripResult {
  const walk = walkJpeg(bytes);
  const parts: Uint8Array[] = [bytes.subarray(0, 2)];
  let insertedOrientation = walk.orientation === 1;
  for (const seg of walk.kept) {
    parts.push(seg.bytes);
    if (!insertedOrientation && seg.marker === APP0) {
      parts.push(orientationOnlyExif(walk.orientation));
      insertedOrientation = true;
    }
  }
  if (!insertedOrientation) parts.splice(1, 0, orientationOnlyExif(walk.orientation));
  return { bytes: concat(parts), removed: walk.removed, orientation: walk.orientation };
}

interface Segment {
  marker: number;
  bytes: Uint8Array;
}

function walkJpeg(bytes: Uint8Array): { kept: Segment[]; removed: string[]; orientation: number } {
  if (!isJpeg(bytes)) throw new Error('This is not a JPG file.');
  const kept: Segment[] = [];
  const removed = new Set<string>();
  let orientation = 1;
  let pos = 2;
  let ended = false;

  while (pos < bytes.length) {
    if (bytes[pos] !== 0xff) throw new Error('This JPG file is damaged.');
    while (bytes[pos + 1] === 0xff) pos++; // fill bytes
    const marker = bytes[pos + 1];

    if (marker === EOI) {
      kept.push({ marker, bytes: bytes.subarray(pos, pos + 2) });
      pos += 2;
      ended = true;
      break;
    }
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      kept.push({ marker, bytes: bytes.subarray(pos, pos + 2) });
      pos += 2;
      continue;
    }
    if (pos + 4 > bytes.length) throw new Error('This JPG file is cut off.');
    const length = (bytes[pos + 2] << 8) | bytes[pos + 3];
    const end = pos + 2 + length;
    if (length < 2 || end > bytes.length) throw new Error('This JPG file is cut off.');
    const data = pos + 4;
    const segment = bytes.subarray(pos, end);

    let keep = true;
    if (marker === APP0) {
      keep = startsWith(bytes, data, 'JFIF') || startsWith(bytes, data, 'JFXX');
      if (!keep) removed.add('Other application data');
    } else if (marker === APP1) {
      keep = false;
      if (startsWith(bytes, data, 'Exif\0\0')) {
        orientation = orientationFromTiff(bytes.subarray(data + 6, end));
        removed.add('EXIF (camera, date, location)');
      } else if (startsWith(bytes, data, 'http://ns.adobe.com/xap/1.0/') || startsWith(bytes, data, 'http://ns.adobe.com/xmp/')) {
        removed.add('XMP (editing history, author)');
      } else {
        removed.add('Other application data');
      }
    } else if (marker === APP2) {
      keep = startsWith(bytes, data, 'ICC_PROFILE\0');
      if (!keep) removed.add(startsWith(bytes, data, 'MPF\0') ? 'Extra embedded images' : 'Other application data');
    } else if (marker === APP14) {
      keep = true;
    } else if (marker >= 0xe3 && marker <= 0xef) {
      keep = false;
      removed.add(marker === 0xed ? 'IPTC (captions, keywords, credits)' : 'Other application data');
    } else if (marker === COM) {
      keep = false;
      removed.add('Comments');
    }
    if (keep) kept.push({ marker, bytes: segment });
    pos = end;

    if (marker === SOS) {
      // Entropy-coded scan data runs until the next real marker.
      const start = pos;
      while (pos < bytes.length - 1) {
        if (bytes[pos] === 0xff) {
          const next = bytes[pos + 1];
          if (next === 0x00 || (next >= 0xd0 && next <= 0xd7)) {
            pos += 2;
            continue;
          }
          if (next === 0xff) {
            pos += 1;
            continue;
          }
          break;
        }
        pos++;
      }
      if (pos >= bytes.length - 1) pos = bytes.length;
      kept.push({ marker: -1, bytes: bytes.subarray(start, pos) });
    }
  }

  if (!ended) {
    // Some cameras write files without EOI; close the image properly.
    kept.push({ marker: EOI, bytes: new Uint8Array([0xff, EOI]) });
  } else if (pos < bytes.length) {
    removed.add('Extra embedded images');
  }
  return { kept, removed: [...removed], orientation };
}

export function concat(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}
