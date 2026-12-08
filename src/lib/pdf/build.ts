/** Creating and rearranging PDFs with pdf-lib. */
import type { PDFDocument as PDFDocumentType, PDFImage } from 'pdf-lib';
import { sniffFile } from '../files';
import { readJpegOrientation, stripJpeg, stripPng } from '../image/metadata';
import { decodeImage, encodeDecoded, imageHasTransparency } from '../image/client';

export type PageSize = 'image' | 'a4' | 'letter';
export type PageOrientation = 'auto' | 'portrait' | 'landscape';

export interface ImagesToPdfOptions {
  pageSize: PageSize;
  orientation: PageOrientation;
  /** Margin in PDF points (1 pt = 1/72 inch). */
  margin: number;
}

/** Portrait sizes in points. */
export const PAGE_SIZES: Record<Exclude<PageSize, 'image'>, [number, number]> = {
  a4: [595.28, 841.89],
  letter: [612, 792],
};

/** Screen images are treated as 96 pixels per inch when the page matches the image. */
const PX_TO_PT = 72 / 96;

const pdfLib = () => import('pdf-lib');

async function newDocument(): Promise<PDFDocumentType> {
  const { PDFDocument } = await pdfLib();
  const doc = await PDFDocument.create({ updateMetadata: false });
  doc.setProducer('Landlock');
  doc.setCreator('Landlock');
  return doc;
}

async function save(doc: PDFDocumentType): Promise<Blob> {
  const bytes = await doc.save({ useObjectStreams: true });
  return new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' });
}

/**
 * Embeds an image, keeping JPG and PNG data as-is where possible (no quality
 * loss) but always without location and camera metadata.
 */
async function embedImage(doc: PDFDocumentType, file: File): Promise<{ image: PDFImage; width: number; height: number }> {
  const kind = await sniffFile(file);
  const bytes = new Uint8Array(await file.arrayBuffer());

  if (kind === 'jpeg' && readJpegOrientation(bytes) === 1) {
    try {
      const image = await doc.embedJpg(stripJpeg(bytes).bytes);
      return { image, width: image.width, height: image.height };
    } catch {
      /* unusual JPG: fall back to re-encoding below */
    }
  }
  if (kind === 'png') {
    try {
      const image = await doc.embedPng(stripPng(bytes).bytes);
      return { image, width: image.width, height: image.height };
    } catch {
      /* fall back to re-encoding below */
    }
  }

  // Rotated JPGs, HEIC, WebP, GIF and others: decode (which applies rotation) and re-encode.
  const bitmap = await decodeImage(file, kind);
  try {
    const keepAlpha = kind !== 'jpeg' && kind !== 'heic' && imageHasTransparency(bitmap);
    const encoded = await encodeDecoded(bitmap, {
      output: keepAlpha ? 'image/png' : 'image/jpeg',
      quality: 0.92,
      resize: { mode: 'none' },
      background: '#ffffff',
    });
    const data = new Uint8Array(await encoded.blob.arrayBuffer());
    const image = keepAlpha ? await doc.embedPng(data) : await doc.embedJpg(data);
    return { image, width: bitmap.width, height: bitmap.height };
  } finally {
    bitmap.close();
  }
}

export function layoutImagePage(imgWidth: number, imgHeight: number, options: ImagesToPdfOptions): { pageWidth: number; pageHeight: number; x: number; y: number; width: number; height: number } {
  const m = Math.max(0, options.margin);
  if (options.pageSize === 'image') {
    const width = imgWidth * PX_TO_PT;
    const height = imgHeight * PX_TO_PT;
    return { pageWidth: width + 2 * m, pageHeight: height + 2 * m, x: m, y: m, width, height };
  }
  let [pw, ph] = PAGE_SIZES[options.pageSize];
  const landscape = options.orientation === 'landscape' || (options.orientation === 'auto' && imgWidth > imgHeight);
  if (landscape) [pw, ph] = [ph, pw];
  const scale = Math.min((pw - 2 * m) / imgWidth, (ph - 2 * m) / imgHeight);
  const width = imgWidth * scale;
  const height = imgHeight * scale;
  return { pageWidth: pw, pageHeight: ph, x: (pw - width) / 2, y: (ph - height) / 2, width, height };
}

export async function imagesToPdf(files: File[], options: ImagesToPdfOptions, onProgress?: (done: number) => void): Promise<Blob> {
  const doc = await newDocument();
  for (let i = 0; i < files.length; i++) {
    const { image, width, height } = await embedImage(doc, files[i]);
    const layout = layoutImagePage(width, height, options);
    const page = doc.addPage([layout.pageWidth, layout.pageHeight]);
    page.drawImage(image, { x: layout.x, y: layout.y, width: layout.width, height: layout.height });
    onProgress?.(i + 1);
  }
  return save(doc);
}

export class PdfReadError extends Error {}

export async function loadPdf(file: File): Promise<PDFDocumentType> {
  const { PDFDocument } = await pdfLib();
  const bytes = new Uint8Array(await file.arrayBuffer());
  try {
    return await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (err) {
    const name = err instanceof Error ? `${err.name} ${err.message}` : String(err);
    if (/encrypt/i.test(name)) {
      throw new PdfReadError(`“${file.name}” is password-protected. Remove the password in a PDF reader, then try again.`);
    }
    throw new PdfReadError(`“${file.name}” couldn't be read as a PDF. It may be damaged.`);
  }
}

export async function mergePdfs(files: File[], onProgress?: (done: number) => void): Promise<Blob> {
  const out = await newDocument();
  for (let i = 0; i < files.length; i++) {
    const src = await loadPdf(files[i]);
    const pages = await out.copyPages(src, src.getPageIndices());
    pages.forEach((p) => out.addPage(p));
    onProgress?.(i + 1);
  }
  return save(out);
}

/** Copies the given 1-based pages, in order, into a new PDF. */
export async function extractPages(source: PDFDocumentType, pages: number[]): Promise<Blob> {
  const out = await newDocument();
  const copied = await out.copyPages(
    source,
    pages.map((p) => p - 1),
  );
  copied.forEach((p) => out.addPage(p));
  return save(out);
}

export interface PageOp {
  /** 1-based page number in the source. */
  page: number;
  /** Extra clockwise rotation in degrees: 0, 90, 180 or 270. */
  rotate: number;
}

/**
 * Writes a new PDF with the given pages, in the given order, each turned by
 * its extra rotation on top of any rotation the page already had. Pages left
 * out are dropped.
 */
export async function organizePdf(source: PDFDocumentType, ops: PageOp[]): Promise<Blob> {
  if (!ops.length) throw new Error('Keep at least one page.');
  const { degrees } = await pdfLib();
  const out = await newDocument();
  const copied = await out.copyPages(
    source,
    ops.map((o) => o.page - 1),
  );
  copied.forEach((page, i) => {
    const turn = (((page.getRotation().angle + ops[i].rotate) % 360) + 360) % 360;
    page.setRotation(degrees(turn));
    out.addPage(page);
  });
  return save(out);
}
