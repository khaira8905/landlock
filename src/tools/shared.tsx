/** State and small pieces shared by the tool pages. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { sniffFile, downloadBlob, zipBlobs, KIND_LABEL, type FileKind } from '../lib/files';
import { takeHandedOffFiles } from '../state/handoff';
import type { RowStatus } from '../components/FileRow';
import { Download, Restart } from '../components/Icons';
import { Ripple } from '../components/motion';
import type { ToolDef } from './registry';

export interface ItemResult {
  blob: Blob;
  name: string;
  url?: string;
  width?: number;
  height?: number;
  note?: string;
}

export interface Item {
  id: string;
  file: File;
  kind: FileKind;
  /** Preview URL for formats the browser can show. */
  url: string | null;
  width?: number;
  height?: number;
  status: RowStatus;
  result?: ItemResult;
  error?: string;
}

const PREVIEWABLE: FileKind[] = ['jpeg', 'png', 'webp', 'gif', 'bmp', 'avif', 'svg'];
let nextId = 0;

function revoke(item: Item) {
  if (item.url) URL.revokeObjectURL(item.url);
  if (item.result?.url) URL.revokeObjectURL(item.result.url);
}

/** A list of input files with per-file status, plus files handed over from the home page. */
export function useItems(tool: ToolDef) {
  const [items, setItems] = useState<Item[]>([]);
  const [rejected, setRejected] = useState<string[]>([]);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const add = useCallback(
    async (files: File[]) => {
      const accepted: Item[] = [];
      const refused: string[] = [];
      for (const file of files) {
        const kind = await sniffFile(file);
        if (!tool.accepts.includes(kind)) {
          refused.push(describeRefusal(file.name, kind, tool));
          continue;
        }
        accepted.push({
          id: `f${nextId++}`,
          file,
          kind,
          url: PREVIEWABLE.includes(kind) ? URL.createObjectURL(file) : null,
          status: 'ready',
        });
      }
      setRejected(refused);
      if (!accepted.length) return;
      setItems((prev) => {
        if (tool.multiple) return [...prev, ...accepted];
        prev.forEach(revoke);
        return accepted.slice(0, 1);
      });
    },
    [tool],
  );

  const update = useCallback((id: string, patch: Partial<Item>) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== id) return it;
        if (patch.result && it.result?.url && patch.result !== it.result) URL.revokeObjectURL(it.result.url);
        return { ...it, ...patch };
      }),
    );
  }, []);

  const remove = useCallback((id: string) => {
    setItems((prev) => {
      const gone = prev.find((it) => it.id === id);
      if (gone) revoke(gone);
      return prev.filter((it) => it.id !== id);
    });
  }, []);

  const clear = useCallback(() => {
    setItems((prev) => {
      prev.forEach(revoke);
      return [];
    });
    setRejected([]);
  }, []);

  useEffect(() => {
    const handed = takeHandedOffFiles();
    if (handed.length) void add(handed);
  }, [add]);

  useEffect(() => () => itemsRef.current.forEach(revoke), []);

  return {
    items,
    setItems,
    add,
    update,
    remove,
    clear,
    rejected,
    dismissRejected: () => setRejected([]),
  };
}

function describeRefusal(name: string, kind: FileKind, tool: ToolDef): string {
  const what = tool.group === 'images' || tool.id === 'images-to-pdf' ? 'an image' : tool.group === 'pdf' ? 'a PDF' : 'a .docx Word file';
  if (kind === 'doc') return `“${name}” is an older Word file (.doc). Open it in Word or LibreOffice and save it as .docx first.`;
  if (kind === 'unknown') return `“${name}” isn't ${what}, so it was left out.`;
  return `“${name}” is ${KIND_LABEL[kind] === 'Word' ? 'a Word file' : `a ${KIND_LABEL[kind]} file`}, not ${what}, so it was left out.`;
}

export function plural(n: number, one: string, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

/** "Download all" for several outputs, or a single download for one. */
export function DownloadResults({ results, zipName, label }: { results: { blob: Blob; name: string }[]; zipName: string; label?: string }) {
  const [busy, setBusy] = useState(false);
  // Rings ripple out once each time a new set of results arrives.
  const signature = results.map((r) => `${r.name}:${r.blob.size}`).join('|');
  if (!results.length) return null;
  if (results.length === 1) {
    return (
      <Ripple trigger={signature}>
        <button type="button" className="btn btn-primary btn-wide" onClick={() => downloadBlob(results[0].blob, results[0].name)}>
          <Download /> {label ?? 'Download'}
        </button>
      </Ripple>
    );
  }
  return (
    <Ripple trigger={signature}>
      <button
        type="button"
        className="btn btn-primary btn-wide"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            downloadBlob(await zipBlobs(results), zipName);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Download /> {busy ? 'Making the .zip…' : `Download all ${results.length} (.zip)`}
      </button>
    </Ripple>
  );
}

export function StartOver({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="btn btn-quiet" onClick={onClick}>
      <Restart /> Start over
    </button>
  );
}

export function errorText(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  return 'Something went wrong while processing this file.';
}
