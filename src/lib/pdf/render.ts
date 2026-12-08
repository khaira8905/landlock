/** Reading and drawing PDF pages with PDF.js, loaded only when a PDF tool needs it. */
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { MAX_CANVAS_AREA } from '../image/resize';

let libPromise: Promise<typeof import('pdfjs-dist')> | null = null;

function pdfjs() {
  libPromise ??= (async () => {
    const [lib, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
    lib.GlobalWorkerOptions.workerSrc = worker.default;
    return lib;
  })();
  return libPromise;
}

export class PdfOpenError extends Error {}

export async function openPdf(file: File): Promise<PDFDocumentProxy> {
  const lib = await pdfjs();
  const data = new Uint8Array(await file.arrayBuffer());
  const base = import.meta.env.BASE_URL;
  try {
    return await lib.getDocument({
      data,
      cMapUrl: `${base}pdfjs/cmaps/`,
      cMapPacked: true,
      standardFontDataUrl: `${base}pdfjs/standard_fonts/`,
      wasmUrl: `${base}pdfjs/wasm/`,
      iccUrl: `${base}pdfjs/iccs/`,
      enableXfa: false,
    }).promise;
  } catch (err) {
    if (err instanceof lib.PasswordException) {
      throw new PdfOpenError(`“${file.name}” is password-protected. Remove the password in a PDF reader, then try again.`);
    }
    throw new PdfOpenError(`“${file.name}” couldn't be read as a PDF. It may be damaged.`);
  }
}

export interface RenderedPage {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  /** True when the page was drawn smaller than asked because the browser's canvas limit was hit. */
  limited: boolean;
}

/** Draws a page on a white canvas. `scale` 1 = 72 dpi. */
export async function renderPage(doc: PDFDocumentProxy, pageNumber: number, scale: number): Promise<RenderedPage> {
  const page = await doc.getPage(pageNumber);
  let viewport = page.getViewport({ scale });
  let limited = false;
  const area = viewport.width * viewport.height;
  if (area > MAX_CANVAS_AREA) {
    viewport = page.getViewport({ scale: scale * Math.sqrt(MAX_CANVAS_AREA / area) * 0.99 });
    limited = true;
  }
  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('The browser could not create a drawing surface.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas, canvasContext: ctx, viewport }).promise;
  page.cleanup();
  return { canvas, width: canvas.width, height: canvas.height, limited };
}

export async function renderPageToBlob(
  doc: PDFDocumentProxy,
  pageNumber: number,
  dpi: number,
  type: 'image/png' | 'image/jpeg',
  quality = 0.9,
): Promise<{ blob: Blob; width: number; height: number; limited: boolean }> {
  const { canvas, width, height, limited } = await renderPage(doc, pageNumber, dpi / 72);
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('The page could not be saved as an image.'))), type, quality));
  canvas.width = canvas.height = 0; // release memory right away
  return { blob, width, height, limited };
}

/** A small preview image as an object URL. Revoke it when done. */
export async function pageThumbnail(doc: PDFDocumentProxy, pageNumber: number, targetWidth = 180): Promise<string> {
  const page = await doc.getPage(pageNumber);
  const base = page.getViewport({ scale: 1 });
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  const { canvas } = await renderPage(doc, pageNumber, (targetWidth * ratio) / base.width);
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('thumbnail'))), 'image/jpeg', 0.8));
  canvas.width = canvas.height = 0;
  return URL.createObjectURL(blob);
}
