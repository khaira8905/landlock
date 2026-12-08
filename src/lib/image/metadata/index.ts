import { isJpeg, stripJpeg, type StripResult } from './jpeg';
import { isPng, stripPng } from './png';
import { isWebp, stripWebp, webpMetadataAsJpeg } from './webp';

export type { StripResult } from './jpeg';
export { readJpegOrientation, stripJpeg } from './jpeg';
export { stripPng } from './png';

/**
 * Strips metadata without re-encoding when the format allows it.
 * Returns null for formats that need re-encoding instead (HEIC, GIF, AVIF…).
 */
export function stripMetadataLossless(bytes: Uint8Array): StripResult | null {
  if (isJpeg(bytes)) return stripJpeg(bytes);
  if (isPng(bytes)) return stripPng(bytes);
  if (isWebp(bytes)) return stripWebp(bytes);
  return null;
}

export interface MetadataField {
  label: string;
  value: string;
}

export interface MetadataGroup {
  title: string;
  fields: MetadataField[];
}

export interface MetadataReport {
  groups: MetadataGroup[];
  /** Total number of tags found, including ones not listed in groups. */
  total: number;
  hasLocation: boolean;
}

function fmtDate(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  }
  if (typeof value === 'string' && value.trim()) return value;
  return null;
}

function str(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (Array.isArray(value)) return value.length ? value.join(', ') : null;
  if (typeof value === 'object') return null;
  const s = String(value).trim();
  return s ? s : null;
}

/** Reads metadata with exifr (loaded on demand) and groups the fields people care about. */
export async function readMetadata(file: Blob): Promise<MetadataReport> {
  const exifr = (await import('exifr')).default;
  let data: Record<string, unknown> | undefined;
  try {
    const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    let source: Blob | Uint8Array = file;
    if (isWebp(head)) {
      const repackaged = webpMetadataAsJpeg(new Uint8Array(await file.arrayBuffer()));
      if (!repackaged) return { groups: [], total: 0, hasLocation: false };
      source = repackaged;
    }
    data = await exifr.parse(source, {
      tiff: true,
      exif: true,
      gps: true,
      xmp: true,
      iptc: true,
      icc: false,
      jfif: false,
      ihdr: false,
      mergeOutput: true,
      translateValues: true,
      reviveValues: true,
    });
  } catch {
    data = undefined;
  }
  if (!data) return { groups: [], total: 0, hasLocation: false };

  const groups: MetadataGroup[] = [];
  const add = (title: string, pairs: [string, string | null][]) => {
    const fields = pairs.filter((p): p is [string, string] => p[1] !== null).map(([label, value]) => ({ label, value }));
    if (fields.length) groups.push({ title, fields });
  };

  const lat = typeof data.latitude === 'number' ? data.latitude : null;
  const lon = typeof data.longitude === 'number' ? data.longitude : null;
  const hasLocation = lat !== null && lon !== null;
  add('Location', [
    ['Coordinates', hasLocation ? `${lat!.toFixed(5)}, ${lon!.toFixed(5)}` : null],
    ['Altitude', typeof data.GPSAltitude === 'number' ? `${Math.round(data.GPSAltitude)} m` : null],
  ]);
  add('Camera', [
    ['Make', str(data.Make)],
    ['Model', str(data.Model)],
    ['Lens', str(data.LensModel)],
    ['Serial number', str(data.BodySerialNumber ?? data.SerialNumber)],
  ]);
  add('Time', [
    ['Taken', fmtDate(data.DateTimeOriginal)],
    ['Modified', fmtDate(data.ModifyDate)],
  ]);
  add('People and software', [
    ['Author', str(data.Artist ?? data.creator ?? data.Creator ?? data.Author)],
    ['Copyright', str(data.Copyright ?? data.rights)],
    ['Software', str(data.Software ?? data.CreatorTool)],
    ['Description', str(data.ImageDescription ?? data.description ?? data.Caption)],
  ]);

  const total = Object.keys(data).filter((k) => k !== 'latitude' && k !== 'longitude').length;
  return { groups, total, hasLocation };
}
