/** Pieces shared by the PDF tools: a drag-to-reorder list and a page thumbnail grid. */
import { useEffect, useState, type ReactNode } from 'react';
import { Reorder, useDragControls } from 'motion/react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { Check, Grip } from '../../components/Icons';
import { openPdf, pageThumbnail } from '../../lib/pdf/render';
import type { Item } from '../shared';
import type { RowStatus } from '../../components/FileRow';

export interface RowParts {
  thumb: ReactNode;
  name: string;
  meta: ReactNode;
  actions: ReactNode;
  status?: RowStatus;
}

export function ReorderList({ items, onReorder, render, disabled }: { items: Item[]; onReorder: (next: Item[]) => void; render: (item: Item, index: number) => RowParts; disabled?: boolean }) {
  const move = (index: number, delta: number) => {
    const to = index + delta;
    if (to < 0 || to >= items.length) return;
    const next = [...items];
    const [moved] = next.splice(index, 1);
    next.splice(to, 0, moved);
    onReorder(next);
  };
  return (
    <Reorder.Group axis="y" as="ul" values={items} onReorder={onReorder} className="file-list">
      {items.map((item, index) => (
        <ReorderRow key={item.id} item={item} parts={render(item, index)} position={index + 1} total={items.length} onMove={(d) => move(index, d)} disabled={disabled} />
      ))}
    </Reorder.Group>
  );
}

function ReorderRow({ item, parts, position, total, onMove, disabled }: { item: Item; parts: RowParts; position: number; total: number; onMove: (delta: number) => void; disabled?: boolean }) {
  const controls = useDragControls();
  return (
    <Reorder.Item
      value={item}
      dragListener={false}
      dragControls={controls}
      className="file-row"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      whileDrag={{
        scale: 1.02,
        boxShadow: '0 18px 40px -18px rgba(0,0,0,0.35)',
        zIndex: 5,
      }}
    >
      <button
        type="button"
        className="grip"
        aria-label={`Move ${item.file.name}. Position ${position} of ${total}. Use the up and down arrow keys.`}
        disabled={disabled}
        onPointerDown={(e) => {
          if (!disabled) controls.start(e);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp') {
            e.preventDefault();
            onMove(-1);
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            onMove(1);
          }
        }}
      >
        <Grip />
      </button>
      <div className="thumb">{parts.thumb}</div>
      <div style={{ minWidth: 0 }}>
        <div className="file-name" title={parts.name}>
          {parts.name}
        </div>
        <div className="file-meta">{parts.meta}</div>
      </div>
      <div className="file-actions">
        {parts.status === 'working' && <span className="spinner" role="img" aria-label="Working" />}
        {parts.actions}
      </div>
    </Reorder.Item>
  );
}

/** Opens a PDF with PDF.js and keeps it open while the component is mounted. */
export function usePdfDoc(file: File | null) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setDoc(null);
    setError(null);
    if (!file) return;
    let cancelled = false;
    let opened: PDFDocumentProxy | null = null;
    openPdf(file)
      .then((d) => {
        opened = d;
        if (cancelled) void d.loadingTask.destroy();
        else setDoc(d);
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message);
      });
    return () => {
      cancelled = true;
      if (opened) void opened.loadingTask.destroy();
    };
  }, [file]);
  return { doc, error };
}

/** Thumbnails for every page, drawn one after another so the page stays responsive. */
export function useThumbnails(doc: PDFDocumentProxy | null) {
  const [thumbs, setThumbs] = useState<Record<number, string>>({});
  useEffect(() => {
    setThumbs({});
    if (!doc) return;
    let cancelled = false;
    const urls: string[] = [];
    (async () => {
      for (let p = 1; p <= doc.numPages && !cancelled; p++) {
        try {
          const url = await pageThumbnail(doc, p, 150);
          if (cancelled) {
            URL.revokeObjectURL(url);
            break;
          }
          urls.push(url);
          setThumbs((t) => ({ ...t, [p]: url }));
        } catch {
          /* a page that fails to draw just has no preview */
        }
      }
    })();
    return () => {
      cancelled = true;
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [doc]);
  return thumbs;
}

export function PageGrid({ count, thumbs, selected, onToggle, label }: { count: number; thumbs: Record<number, string>; selected: Set<number>; onToggle?: (page: number) => void; label: string }) {
  return (
    <div className="panel">
      <div className="pages" role="group" aria-label={label}>
        {Array.from({ length: count }, (_, i) => i + 1).map((p) => {
          const on = selected.has(p);
          return (
            <button key={p} type="button" className="page-tile" aria-pressed={on} onClick={() => onToggle?.(p)} disabled={!onToggle}>
              <span className="sheet">
                {thumbs[p] ? <img src={thumbs[p]} alt="" /> : <span className="spinner" aria-hidden="true" />}
                {on && (
                  <span className="tick">
                    <Check />
                  </span>
                )}
              </span>
              <span>Page {p}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
