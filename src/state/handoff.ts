/**
 * Small in-memory channels between pages:
 * - files dropped on the home page, handed to the tool the user picks;
 * - drop positions, so the terrain can raise a hill where a file landed.
 */

let handedOff: File[] = [];

export function handOffFiles(files: File[]): void {
  handedOff = files;
}

export function takeHandedOffFiles(): File[] {
  const files = handedOff;
  handedOff = [];
  return files;
}

type DropListener = (point: { x: number; y: number }) => void;
const dropListeners = new Set<DropListener>();

export function announceDrop(point: { x: number; y: number }): void {
  dropListeners.forEach((l) => l(point));
}

export function onDrop(listener: DropListener): () => void {
  dropListeners.add(listener);
  return () => dropListeners.delete(listener);
}
