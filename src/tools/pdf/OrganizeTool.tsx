/** Rotate, remove and reorder the pages of one PDF. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, useDragControls, useReducedMotion, type PanInfo } from 'motion/react';
import { DropZone } from '../../components/DropZone';
import { FileRow } from '../../components/FileRow';
import { Notice } from '../../components/controls';
import { Close, FilePdf, Grip, RotateLeft, RotateRight, Trash, Undo } from '../../components/Icons';
import { RunButton } from '../../components/motion';
import { ToolPage, Workspace } from '../../components/ToolPage';
import { loadPdf, organizePdf } from '../../lib/pdf/build';
import { baseName, formatBytes } from '../../lib/files';
import { acceptAttr, type ToolDef } from '../registry';
import { DownloadResults, StartOver, errorText, plural, useItems } from '../shared';
import { usePdfDoc, useThumbnails } from './common';

interface PageState {
  /** 1-based page number in the original file. */
  page: number;
  /** Extra clockwise turn in degrees; may go past ±360 so the animation always turns the short way. */
  turn: number;
  removed: boolean;
}

const norm = (deg: number) => ((deg % 360) + 360) % 360;
const fresh = (count: number): PageState[] =>
  Array.from({ length: count }, (_, i) => ({
    page: i + 1,
    turn: 0,
    removed: false,
  }));

export default function OrganizeTool({ tool }: { tool: ToolDef }) {
  const { items, add, clear, rejected } = useItems(tool);
  const file = items[0]?.file ?? null;
  const { doc, error: openError } = usePdfDoc(file);
  const thumbs = useThumbnails(doc);
  const count = doc?.numPages ?? 0;

  const [pages, setPages] = useState<PageState[]>([]);
  const [result, setResult] = useState<{ blob: Blob; name: string } | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [announce, setAnnounce] = useState('');

  useEffect(() => {
    setPages(fresh(count));
    setResult(null);
    setError(null);
  }, [doc, count]);

  const change = (next: PageState[], message?: string) => {
    setPages(next);
    setResult(null);
    if (message) setAnnounce(message);
  };

  const patch = (page: number, p: Partial<PageState>, message?: string) =>
    change(
      pages.map((s) => (s.page === page ? { ...s, ...p } : s)),
      message,
    );

  const move = (from: number, to: number) => {
    if (to < 0 || to >= pages.length || from === to) return;
    const next = [...pages];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    change(next, `Page ${moved.page} moved to position ${to + 1} of ${pages.length}.`);
  };

  const kept = pages.filter((p) => !p.removed);
  const removed = pages.length - kept.length;
  const turned = kept.filter((p) => norm(p.turn) !== 0).length;
  const moved = kept.some((p, i) => i > 0 && p.page < kept[i - 1].page);
  const untouched = !removed && !turned && !moved;

  async function run() {
    if (!file || !kept.length) return;
    setRunning(true);
    setError(null);
    try {
      const source = await loadPdf(file);
      const blob = await organizePdf(
        source,
        kept.map((p) => ({ page: p.page, rotate: norm(p.turn) })),
      );
      setResult({ blob, name: `${baseName(file.name)}-organized.pdf` });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setRunning(false);
    }
  }

  const main = (
    <>
      {!file ? (
        <DropZone accept={acceptAttr(tool)} multiple={false} onFiles={add} title="Drop a PDF here" hint="Drag pages into a new order, turn them, or take some out." buttonLabel="Choose a PDF" />
      ) : (
        <ul className="file-list">
          <FileRow
            name={file.name}
            status="ready"
            thumb={thumbs[1] ? <img src={thumbs[1]} alt="" /> : <FilePdf />}
            meta={
              <>
                <span>{count ? plural(count, 'page') : 'Reading…'}</span>
                <span>{formatBytes(file.size)}</span>
              </>
            }
            actions={
              <button type="button" className="icon-btn" aria-label="Choose a different PDF" onClick={clear}>
                <Close />
              </button>
            }
          />
        </ul>
      )}
      {rejected.map((r) => (
        <Notice key={r} tone="error">
          {r}
        </Notice>
      ))}
      {openError && <Notice tone="error">{openError}</Notice>}
      {pages.length > 0 && <OrganizeGrid pages={pages} thumbs={thumbs} onMove={move} onPatch={patch} />}
      <p className="visually-hidden" aria-live="polite">
        {announce}
      </p>
    </>
  );

  const settings = (
    <>
      <h2>Pages</h2>
      {pages.length ? (
        <dl className="summary">
          <div>
            <dt>Keeping</dt>
            <dd className="num">{kept.length}</dd>
          </div>
          <div>
            <dt>Removed</dt>
            <dd className="num">{removed}</dd>
          </div>
          <div>
            <dt>Turned</dt>
            <dd className="num">{turned}</dd>
          </div>
        </dl>
      ) : (
        <p className="settings-note">Choose a PDF to see its pages.</p>
      )}
      <p className="settings-note">Drag a page to move it, or focus its handle and use the arrow keys. Your original file is not changed.</p>
      <div className="icon-row" role="group" aria-label="Turn every page">
        <button
          type="button"
          className="tool-btn"
          disabled={!pages.length}
          onClick={() =>
            change(
              pages.map((p) => ({ ...p, turn: p.turn - 90 })),
              'Every page turned left.',
            )
          }
        >
          <RotateLeft /> <span>All left</span>
        </button>
        <button
          type="button"
          className="tool-btn"
          disabled={!pages.length}
          onClick={() =>
            change(
              pages.map((p) => ({ ...p, turn: p.turn + 90 })),
              'Every page turned right.',
            )
          }
        >
          <RotateRight /> <span>All right</span>
        </button>
      </div>
      <div className="settings-actions">
        {!kept.length && pages.length > 0 && <Notice tone="error">Keep at least one page.</Notice>}
        {error && <Notice tone="error">{error}</Notice>}
        <RunButton running={running} disabled={!kept.length || untouched || !!result} onClick={run} runningLabel="Saving…">
          {result ? 'Saved' : untouched && pages.length ? 'No changes yet' : 'Save new PDF'}
        </RunButton>
        {result && !running && <DownloadResults results={[result]} zipName="organized.zip" />}
        {!untouched && (
          <button type="button" className="btn btn-quiet" onClick={() => change(fresh(count), 'All changes undone.')}>
            <Undo /> Undo all changes
          </button>
        )}
        {file && !running && <StartOver onClick={clear} />}
      </div>
    </>
  );

  return (
    <ToolPage tool={tool}>
      <Workspace main={main} settings={settings} />
    </ToolPage>
  );
}

function OrganizeGrid({
  pages,
  thumbs,
  onMove,
  onPatch,
}: {
  pages: PageState[];
  thumbs: Record<number, string>;
  onMove: (from: number, to: number) => void;
  onPatch: (page: number, p: Partial<PageState>, message?: string) => void;
}) {
  const tiles = useRef(new Map<number, HTMLLIElement>());
  const order = useMemo(() => pages.map((p) => p.page), [pages]);

  // While dragging, the page under the pointer gives the new position.
  function onDrag(page: number, info: PanInfo) {
    const x = info.point.x - window.scrollX;
    const y = info.point.y - window.scrollY;
    for (const [other, el] of tiles.current) {
      if (other === page) continue;
      const r = el.getBoundingClientRect();
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) {
        onMove(order.indexOf(page), order.indexOf(other));
        return;
      }
    }
  }

  return (
    <div className="panel">
      <ol className="organize-grid" aria-label="Pages in their new order">
        {pages.map((p, index) => (
          <OrganizeTile
            key={p.page}
            state={p}
            index={index}
            total={pages.length}
            thumb={thumbs[p.page]}
            register={(el) => {
              if (el) tiles.current.set(p.page, el);
              else tiles.current.delete(p.page);
            }}
            onDrag={(info) => onDrag(p.page, info)}
            onMove={onMove}
            onPatch={onPatch}
          />
        ))}
      </ol>
    </div>
  );
}

function OrganizeTile({
  state: p,
  index,
  total,
  thumb,
  register,
  onDrag,
  onMove,
  onPatch,
}: {
  state: PageState;
  index: number;
  total: number;
  thumb?: string;
  register: (el: HTMLLIElement | null) => void;
  onDrag: (info: PanInfo) => void;
  onMove: (from: number, to: number) => void;
  onPatch: (page: number, p: Partial<PageState>, message?: string) => void;
}) {
  const controls = useDragControls();
  const [dragging, setDragging] = useState(false);
  const reduce = useReducedMotion();
  return (
    <motion.li
      ref={register}
      layout={!reduce}
      className="organize-tile"
      data-removed={p.removed}
      data-dragging={dragging}
      drag={!p.removed}
      dragListener={false}
      dragControls={controls}
      dragSnapToOrigin
      dragElastic={0.12}
      dragMomentum={false}
      // A mouse can drag the whole tile; on touch only the handle drags, so the page still scrolls.
      onPointerDown={(e) => {
        if (!p.removed && e.pointerType === 'mouse' && e.button === 0 && !(e.target as HTMLElement).closest('button')) controls.start(e);
      }}
      onDragStart={() => setDragging(true)}
      onDrag={(_, info) => onDrag(info)}
      onDragEnd={() => setDragging(false)}
      whileDrag={{ scale: 1.05, zIndex: 5, boxShadow: '0 24px 48px -20px rgba(0,0,0,0.45)' }}
      transition={{ type: 'spring', stiffness: 520, damping: 40 }}
    >
      <span className="organize-sheet">
        {thumb ? (
          <motion.img src={thumb} alt="" draggable={false} animate={{ rotate: p.turn }} transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 260, damping: 24 }} />
        ) : (
          <span className="spinner" aria-hidden="true" />
        )}
        {p.removed && <span className="organize-removed">Removed</span>}
      </span>
      <span className="organize-label">
        <button
          type="button"
          className="grip"
          aria-label={`Move page ${p.page}. Position ${index + 1} of ${total}. Use the arrow keys.`}
          disabled={p.removed}
          onPointerDown={(e) => {
            if (!p.removed) controls.start(e);
          }}
          onKeyDown={(e) => {
            const delta = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : 0;
            if (!delta) return;
            e.preventDefault();
            onMove(index, index + delta);
          }}
        >
          <Grip />
        </button>
        <span className="num">Page {p.page}</span>
        {norm(p.turn) !== 0 && <span className="organize-turn num">{norm(p.turn)}°</span>}
      </span>
      <span className="organize-actions">
        {p.removed ? (
          <button type="button" className="btn btn-quiet btn-small" onClick={() => onPatch(p.page, { removed: false }, `Page ${p.page} restored.`)}>
            <Undo /> Restore
          </button>
        ) : (
          <>
            <button type="button" className="icon-btn" aria-label={`Turn page ${p.page} left`} onClick={() => onPatch(p.page, { turn: p.turn - 90 })}>
              <RotateLeft />
            </button>
            <button type="button" className="icon-btn" aria-label={`Turn page ${p.page} right`} onClick={() => onPatch(p.page, { turn: p.turn + 90 })}>
              <RotateRight />
            </button>
            <button type="button" className="icon-btn danger" aria-label={`Remove page ${p.page}`} onClick={() => onPatch(p.page, { removed: true }, `Page ${p.page} removed.`)}>
              <Trash />
            </button>
          </>
        )}
      </span>
    </motion.li>
  );
}
