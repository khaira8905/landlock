/**
 * Main-thread entry point for image work. Decodes what the worker can't
 * (HEIC, SVG), then hands the job to the worker so the page stays responsive.
 */
import { sniffFile, type FileKind } from '../files';
import { renderImage, hasTransparency, type ImageJobOptions, type ImageJobResult, type CanvasFactory } from './pipeline';
import type { WorkerRequest, WorkerResponse } from './worker';

const domCanvas: CanvasFactory = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};

let worker: Worker | null | undefined;
let nextId = 1;
const pending = new Map<number, (res: WorkerResponse) => void>();

function getWorker(): Worker | null {
  if (worker !== undefined) return worker;
  if (typeof OffscreenCanvas === 'undefined' || typeof Worker === 'undefined') {
    worker = null;
    return worker;
  }
  try {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
      const resolve = pending.get(e.data.id);
      pending.delete(e.data.id);
      resolve?.(e.data);
    };
    worker.onerror = () => {
      // If the worker itself fails to start, fall back to the main thread.
      worker?.terminate();
      worker = null;
      for (const [id, resolve] of pending) resolve({ id, ok: false, stage: 'decode', fatal: false, error: 'worker failed' });
      pending.clear();
    };
  } catch {
    worker = null;
  }
  return worker;
}

function runInWorker(w: Worker, source: Blob | ImageBitmap, options: ImageJobOptions): Promise<WorkerResponse> {
  const id = nextId++;
  return new Promise((resolve) => {
    pending.set(id, resolve);
    const message: WorkerRequest = { id, source, options };
    w.postMessage(message, source instanceof ImageBitmap ? [source] : []);
  });
}

export class ImageDecodeError extends Error {}

const UNREADABLE: Partial<Record<FileKind, string>> = {
  tiff: "This browser can't open TIFF images. Safari can; or convert it to PNG first.",
  pdf: 'This is a PDF. Use PDF to images to turn its pages into pictures.',
  docx: 'This is a Word document, not an image.',
  doc: 'This is a Word document, not an image.',
};

/** Decodes any image the browser can show, plus HEIC via libheif. */
export async function decodeImage(file: Blob, kind?: FileKind): Promise<ImageBitmap> {
  const k = kind ?? (await sniffFile(file));
  if (k === 'heic') {
    try {
      const { heicTo } = await import('heic-to/csp');
      return await heicTo({ blob: file, type: 'bitmap' });
    } catch {
      throw new ImageDecodeError("This HEIC photo couldn't be read. It may be damaged or use an unusual format.");
    }
  }
  if (k !== 'svg') {
    try {
      return await createImageBitmap(file);
    } catch {
      /* fall through to <img>, which some browsers handle more broadly */
    }
  }
  try {
    return await decodeWithImgElement(file);
  } catch {
    throw new ImageDecodeError(UNREADABLE[k] ?? "This file couldn't be opened as an image.");
  }
}

async function decodeWithImgElement(file: Blob): Promise<ImageBitmap> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    // SVGs without width/height report 0; give them a sensible size.
    const w = img.naturalWidth || 1024;
    const h = img.naturalHeight || 1024;
    const canvas = domCanvas(w, h);
    (canvas.getContext('2d') as CanvasRenderingContext2D).drawImage(img, 0, 0, w, h);
    return await createImageBitmap(canvas);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Decodes, resizes and encodes one image. */
export async function processImage(file: Blob, options: ImageJobOptions): Promise<ImageJobResult> {
  const kind = await sniffFile(file);
  const w = getWorker();
  const needsMainDecode = kind === 'heic' || kind === 'svg';

  if (w) {
    let source: Blob | ImageBitmap = needsMainDecode ? await decodeImage(file, kind) : file;
    let res = await runInWorker(w, source, options);
    if (!res.ok && res.stage === 'decode' && !needsMainDecode && getWorker()) {
      source = await decodeImage(file, kind);
      res = await runInWorker(w, source, options);
    }
    if (res.ok) {
      const { blob, width, height, quality, reachedTarget, scaledBy } = res;
      return { blob, width, height, quality, reachedTarget, scaledBy };
    }
    if (res.fatal || res.stage === 'encode') throw new Error(res.error);
    // Worker unavailable: fall through to the main thread.
  }

  const bitmap = await decodeImage(file, kind);
  try {
    return await renderImage(bitmap, options, domCanvas);
  } finally {
    bitmap.close();
  }
}

/** Reads pixel size without keeping the decoded image around. */
export async function imageSize(file: Blob): Promise<{ width: number; height: number }> {
  const bitmap = await decodeImage(file);
  const size = { width: bitmap.width, height: bitmap.height };
  bitmap.close();
  return size;
}

export function imageHasTransparency(bitmap: ImageBitmap): boolean {
  return hasTransparency(bitmap, domCanvas);
}

/** Encodes an already-decoded image on the main thread. */
export function encodeDecoded(bitmap: ImageBitmap, options: ImageJobOptions): Promise<ImageJobResult> {
  return renderImage(bitmap, options, domCanvas);
}
