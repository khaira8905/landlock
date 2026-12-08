import { concat, type StripResult } from './jpeg';

/**
 * Removes text and EXIF chunks from a PNG without touching the image data.
 * Colour information (iCCP, sRGB, gAMA, cHRM) and animation chunks are kept.
 */

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const DROP: Record<string, string> = {
  tEXt: 'Text notes (author, software, comments)',
  zTXt: 'Text notes (author, software, comments)',
  iTXt: 'Text notes (author, software, comments)',
  eXIf: 'EXIF (camera, date, location)',
  tIME: 'Last-modified time',
};

export function isPng(bytes: Uint8Array): boolean {
  return SIGNATURE.every((b, i) => bytes[i] === b);
}

export function stripPng(bytes: Uint8Array): StripResult {
  if (!isPng(bytes)) throw new Error('This is not a PNG file.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const parts: Uint8Array[] = [bytes.subarray(0, 8)];
  const removed = new Set<string>();
  let pos = 8;
  let sawEnd = false;

  while (pos + 12 <= bytes.length) {
    const length = view.getUint32(pos);
    const type = String.fromCharCode(bytes[pos + 4], bytes[pos + 5], bytes[pos + 6], bytes[pos + 7]);
    const end = pos + 12 + length;
    if (end > bytes.length) throw new Error('This PNG file is cut off.');
    if (DROP[type]) removed.add(DROP[type]);
    else parts.push(bytes.subarray(pos, end));
    pos = end;
    if (type === 'IEND') {
      sawEnd = true;
      break;
    }
  }
  if (!sawEnd) throw new Error('This PNG file is cut off.');
  if (pos < bytes.length) removed.add('Data after the end of the image');
  return { bytes: concat(parts), removed: [...removed], orientation: 1 };
}
