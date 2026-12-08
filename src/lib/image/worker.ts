/// <reference lib="webworker" />
import { renderImage, UnsupportedOutputError, type ImageJobOptions } from './pipeline';

export interface WorkerRequest {
  id: number;
  source: Blob | ImageBitmap;
  options: ImageJobOptions;
}

export type WorkerResponse =
  | { id: number; ok: true; blob: Blob; width: number; height: number; quality?: number; reachedTarget?: boolean; scaledBy?: number }
  | { id: number; ok: false; error: string; stage: 'decode' | 'encode'; fatal: boolean };

const scope = self as unknown as DedicatedWorkerGlobalScope;

scope.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const { id, source, options } = event.data;
  let bitmap: ImageBitmap;
  try {
    bitmap = source instanceof ImageBitmap ? source : await createImageBitmap(source);
  } catch (err) {
    scope.postMessage({ id, ok: false, stage: 'decode', fatal: false, error: String(err) } satisfies WorkerResponse);
    return;
  }
  try {
    const result = await renderImage(bitmap, options, (w, h) => new OffscreenCanvas(w, h));
    scope.postMessage({ id, ok: true, ...result } satisfies WorkerResponse);
  } catch (err) {
    const fatal = err instanceof UnsupportedOutputError;
    scope.postMessage({ id, ok: false, stage: 'encode', fatal, error: err instanceof Error ? err.message : String(err) } satisfies WorkerResponse);
  } finally {
    bitmap.close();
  }
};
