import { concat, type StripResult } from './jpeg';

/**
 * Removes EXIF and XMP chunks from a WebP without re-encoding, and clears the
 * matching flags in the VP8X header so decoders don't look for them.
 */

const FLAG_EXIF = 0x08;
const FLAG_XMP = 0x04;

function fourcc(bytes: Uint8Array, at: number): string {
  return String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]);
}

export function isWebp(bytes: Uint8Array): boolean {
  return bytes.length >= 12 && fourcc(bytes, 0) === 'RIFF' && fourcc(bytes, 8) === 'WEBP';
}

export function stripWebp(bytes: Uint8Array): StripResult {
  if (!isWebp(bytes)) throw new Error('This is not a WebP file.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const riffEnd = Math.min(bytes.length, 8 + view.getUint32(4, true));
  const chunks: Uint8Array[] = [];
  const removed = new Set<string>();
  let pos = 12;

  while (pos + 8 <= riffEnd) {
    const type = fourcc(bytes, pos);
    const size = view.getUint32(pos + 4, true);
    const end = pos + 8 + size + (size % 2);
    if (pos + 8 + size > bytes.length) throw new Error('This WebP file is cut off.');
    const chunk = bytes.subarray(pos, Math.min(end, bytes.length));
    if (type === 'EXIF') removed.add('EXIF (camera, date, location)');
    else if (type === 'XMP ') removed.add('XMP (editing history, author)');
    else if (type === 'VP8X') {
      const copy = chunk.slice();
      copy[8] &= ~(FLAG_EXIF | FLAG_XMP);
      chunks.push(copy);
    } else chunks.push(chunk);
    pos = end;
  }

  const body = concat(chunks);
  const header = new Uint8Array(12);
  header.set(bytes.subarray(0, 4), 0);
  new DataView(header.buffer).setUint32(4, body.length + 4, true);
  header.set(bytes.subarray(8, 12), 8);
  return { bytes: concat([header, body]), removed: [...removed], orientation: 1 };
}

/**
 * exifr can't read WebP containers, so this repackages a WebP's EXIF and XMP
 * chunks as the APP1 segments of an otherwise empty JPEG, which exifr can read.
 * Returns null when the file carries neither.
 */
export function webpMetadataAsJpeg(bytes: Uint8Array): Uint8Array | null {
  if (!isWebp(bytes)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const riffEnd = Math.min(bytes.length, 8 + view.getUint32(4, true));
  const segments: Uint8Array[] = [];
  const app1 = (prefix: Uint8Array, payload: Uint8Array) => {
    const length = 2 + prefix.length + payload.length;
    if (length > 0xffff) return;
    const head = new Uint8Array([0xff, 0xe1, length >> 8, length & 0xff]);
    segments.push(head, prefix, payload);
  };
  const ascii = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
  let pos = 12;
  while (pos + 8 <= riffEnd) {
    const type = fourcc(bytes, pos);
    const size = view.getUint32(pos + 4, true);
    if (pos + 8 + size > bytes.length) break;
    let payload = bytes.subarray(pos + 8, pos + 8 + size);
    if (type === 'EXIF') {
      // Some writers keep JPEG's "Exif\0\0" prefix inside the chunk.
      if (fourcc(payload, 0) === 'Exif') payload = payload.subarray(6);
      app1(ascii('Exif\0\0'), payload);
    } else if (type === 'XMP ') {
      app1(ascii('http://ns.adobe.com/xap/1.0/\0'), payload);
    }
    pos += 8 + size + (size % 2);
  }
  if (!segments.length) return null;
  return concat([new Uint8Array([0xff, 0xd8]), ...segments, new Uint8Array([0xff, 0xd9])]);
}
