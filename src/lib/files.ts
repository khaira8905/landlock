/** Helpers for naming, sizing, identifying and saving files. */

export type FileKind = 'jpeg' | 'png' | 'webp' | 'gif' | 'bmp' | 'avif' | 'heic' | 'svg' | 'tiff' | 'pdf' | 'docx' | 'doc' | 'unknown';

export const IMAGE_KINDS: FileKind[] = ['jpeg', 'png', 'webp', 'gif', 'bmp', 'avif', 'heic', 'svg', 'tiff'];

const HEIC_BRANDS = ['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'hevm', 'hevs'];

function ascii(bytes: Uint8Array, start: number, length: number): string {
  let out = '';
  for (let i = start; i < start + length && i < bytes.length; i++) out += String.fromCharCode(bytes[i]);
  return out;
}

/** Identifies a file from its first bytes, falling back to its extension. */
export function sniffBytes(head: Uint8Array, name = ''): FileKind {
  const b = head;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b[0] === 0x89 && ascii(b, 1, 3) === 'PNG') return 'png';
  if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') return 'webp';
  if (ascii(b, 0, 4) === 'GIF8') return 'gif';
  if (b[0] === 0x42 && b[1] === 0x4d) return 'bmp';
  if ((b[0] === 0x49 && b[1] === 0x49 && b[2] === 0x2a && b[3] === 0) || (b[0] === 0x4d && b[1] === 0x4d && b[2] === 0 && b[3] === 0x2a)) return 'tiff';
  if (ascii(b, 0, 5) === '%PDF-') return 'pdf';
  if (b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0) return 'doc';
  if (ascii(b, 4, 4) === 'ftyp') {
    const boxSize = (b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3];
    const brands = [ascii(b, 8, 4)];
    for (let i = 16; i + 4 <= Math.min(boxSize, b.length); i += 4) brands.push(ascii(b, i, 4));
    if (brands.some((x) => x === 'avif' || x === 'avis')) return 'avif';
    if (brands.some((x) => HEIC_BRANDS.includes(x))) return 'heic';
    if (brands.includes('mif1') || brands.includes('msf1')) return 'heic';
  }
  const ext = extensionOf(name);
  if (b[0] === 0x50 && b[1] === 0x4b && ext === 'docx') return 'docx';
  const text = ascii(b, 0, Math.min(b.length, 256)).trimStart().toLowerCase();
  if (text.startsWith('<svg') || (text.startsWith('<?xml') && text.includes('<svg'))) return 'svg';
  if (ext === 'svg') return 'svg';
  return 'unknown';
}

export async function sniffFile(file: Blob & { name?: string }): Promise<FileKind> {
  const head = new Uint8Array(await file.slice(0, 512).arrayBuffer());
  return sniffBytes(head, file.name ?? '');
}

export function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

export function baseName(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

export function replaceExtension(name: string, ext: string): string {
  return `${baseName(name)}.${ext}`;
}

export const MIME_EXTENSION: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
  'text/html': 'html',
  'text/plain': 'txt',
};

export const KIND_LABEL: Record<FileKind, string> = {
  jpeg: 'JPG',
  png: 'PNG',
  webp: 'WebP',
  gif: 'GIF',
  bmp: 'BMP',
  avif: 'AVIF',
  heic: 'HEIC',
  svg: 'SVG',
  tiff: 'TIFF',
  pdf: 'PDF',
  docx: 'Word',
  doc: 'Word 97–2003',
  unknown: 'Unknown',
};

/** 1536 → "1.5 KB". Uses 1 KB = 1024 bytes, which is what upload forms usually mean. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  const digits = value >= 100 ? 0 : value >= 10 ? 1 : 2;
  // Trim trailing zeros after the decimal point only: "1.50" → "1.5", "2.00" → "2", "100" stays.
  const text = value
    .toFixed(digits)
    .replace(/(\.\d*?)0+$/, '$1')
    .replace(/\.$/, '');
  return `${text} ${units[unit]}`;
}

/** Percentage change from `before` to `after`, rounded: 1000 → 400 gives -60. */
export function percentChange(before: number, after: number): number {
  if (before <= 0) return 0;
  return Math.round(((after - before) / before) * 100);
}

/** Makes every name in the list unique by adding " (2)", " (3)" and so on. */
export function uniqueNames(names: string[]): string[] {
  const used = new Set<string>();
  return names.map((name) => {
    let candidate = name;
    let n = 2;
    while (used.has(candidate.toLowerCase())) {
      const ext = extensionOf(name);
      candidate = ext ? `${baseName(name)} (${n}).${ext}` : `${name} (${n})`;
      n++;
    }
    used.add(candidate.toLowerCase());
    return candidate;
  });
}

/** Saves a blob through the browser's normal download flow. */
export function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Bundles outputs into one .zip. Images and PDFs are already compressed, so they are stored as-is. */
export async function zipBlobs(entries: { name: string; blob: Blob }[]): Promise<Blob> {
  const { zip } = await import('fflate');
  const names = uniqueNames(entries.map((e) => e.name));
  const files: Record<string, [Uint8Array, { level: 0 | 6 }]> = {};
  for (let i = 0; i < entries.length; i++) {
    const bytes = new Uint8Array(await entries[i].blob.arrayBuffer());
    const compressible = /\.(txt|html|svg|bmp)$/i.test(names[i]);
    files[names[i]] = [bytes, { level: compressible ? 6 : 0 }];
  }
  return new Promise((resolve, reject) => {
    zip(files, (err, data) => (err ? reject(err) : resolve(new Blob([data as Uint8Array<ArrayBuffer>], { type: 'application/zip' }))));
  });
}
