/**
 * Optional before/after view for a finished image. Opens only from its
 * "Compare" button, so nothing is shown unless asked for.
 */
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Dialog } from './Dialog';
import { Segmented } from './controls';
import { decodeImage } from '../lib/image/client';
import { formatBytes, KIND_LABEL, MIME_EXTENSION, type FileKind } from '../lib/files';

const BROWSER_CAN_SHOW: FileKind[] = ['jpeg', 'png', 'webp', 'gif', 'bmp', 'avif', 'svg'];

interface Side {
  url: string;
  width: number;
  height: number;
  label: string;
  bytes: number;
}

interface Props {
  open: boolean;
  onClose: () => void;
  file: File;
  kind: FileKind;
  /** Preview URL of the original if the browser can show it. */
  originalUrl: string | null;
  result: { blob: Blob; url?: string; name: string; width?: number; height?: number };
}

/** Loads a URL as an image to learn its size. */
function measure(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth || 1, height: img.naturalHeight || 1 });
    img.onerror = () => reject(new Error('This image could not be shown.'));
    img.src = url;
  });
}

export function CompareDialog({ open, onClose, file, kind, originalUrl, result }: Props) {
  const [before, setBefore] = useState<Side | null>(null);
  const [after, setAfter] = useState<Side | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const made: string[] = [];
    setError(null);
    (async () => {
      try {
        let url = originalUrl && BROWSER_CAN_SHOW.includes(kind) ? originalUrl : null;
        if (!url) {
          // HEIC and similar: decode here and show a PNG copy of the original.
          const bitmap = await decodeImage(file, kind);
          const canvas = document.createElement('canvas');
          canvas.width = bitmap.width;
          canvas.height = bitmap.height;
          canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
          bitmap.close();
          const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
          if (!blob) throw new Error('The original could not be shown.');
          url = URL.createObjectURL(blob);
          made.push(url);
        }
        const afterUrl = result.url ?? URL.createObjectURL(result.blob);
        if (!result.url) made.push(afterUrl);
        const [b, a] = await Promise.all([measure(url), measure(afterUrl)]);
        if (cancelled) return;
        setBefore({ url, ...b, label: KIND_LABEL[kind], bytes: file.size });
        const ext = MIME_EXTENSION[result.blob.type];
        setAfter({ url: afterUrl, ...a, label: ext ? ext.toUpperCase() : 'Image', bytes: result.blob.size });
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'The images could not be shown.');
      }
    })();
    return () => {
      cancelled = true;
      made.forEach((u) => URL.revokeObjectURL(u));
      setBefore(null);
      setAfter(null);
    };
  }, [open, file, kind, originalUrl, result]);

  return (
    <Dialog open={open} onClose={onClose} title={`Compare: ${result.name}`} className="compare-dialog">
      {error && <p className="error">{error}</p>}
      {!error && (!before || !after) && (
        <div className="compare-loading">
          <span className="spinner" aria-hidden="true" /> Preparing the comparison…
        </div>
      )}
      {before && after && <CompareView before={before} after={after} />}
    </Dialog>
  );
}

type Zoom = 'fit' | 'actual';

function CompareView({ before, after }: { before: Side; after: Side }) {
  const [split, setSplit] = useState(50);
  const [zoom, setZoom] = useState<Zoom>('fit');
  const stageRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  // A slider over both images only makes sense when they have the same shape.
  const sameShape = Math.abs(before.width / before.height - after.width / after.height) < 0.01;

  function setFromPointer(e: PointerEvent<HTMLDivElement>) {
    const r = stageRef.current!.getBoundingClientRect();
    setSplit(Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width) * 100)));
  }

  // When zooming in, start with the divider in view.
  useEffect(() => {
    const box = scrollRef.current;
    if (!box || zoom !== 'actual') return;
    box.scrollLeft = (box.scrollWidth * split) / 100 - box.clientWidth / 2;
    box.scrollTop = (box.scrollHeight - box.clientHeight) / 2;
    // Only on a zoom change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom]);

  const saved = before.bytes - after.bytes;
  const facts = (
    <dl className="compare-facts">
      <div>
        <dt>Before</dt>
        <dd className="num">
          {before.label} · {formatBytes(before.bytes)} · {before.width} × {before.height}
        </dd>
      </div>
      <div>
        <dt>After</dt>
        <dd className="num">
          {after.label} · {formatBytes(after.bytes)} · {after.width} × {after.height}
          {saved > 0 && <span className="delta"> {Math.round((saved / before.bytes) * 100)}% smaller</span>}
        </dd>
      </div>
    </dl>
  );

  if (!sameShape) {
    return (
      <>
        <p className="settings-note">The new image has a different shape, so the two are shown side by side.</p>
        <div className="compare-side">
          <figure>
            <img src={before.url} alt="Before" />
            <figcaption>Before</figcaption>
          </figure>
          <figure>
            <img src={after.url} alt="After" />
            <figcaption>After</figcaption>
          </figure>
        </div>
        {facts}
      </>
    );
  }

  const ratio = after.width / after.height;
  const stageStyle =
    zoom === 'actual' ? { width: after.width, aspectRatio: `${after.width} / ${after.height}` } : { width: `min(100%, calc(62vh * ${ratio}))`, aspectRatio: `${after.width} / ${after.height}` };

  return (
    <>
      <div className="compare-tools">
        <Segmented<Zoom>
          label="Zoom"
          hideLabel
          value={zoom}
          onChange={setZoom}
          options={[
            { value: 'fit', label: 'Fit' },
            { value: 'actual', label: 'Actual pixels' },
          ]}
        />
      </div>
      <div className="compare-scroll" ref={scrollRef} data-zoom={zoom}>
        <div
          className="compare-stage"
          ref={stageRef}
          style={stageStyle}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            dragging.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            setFromPointer(e);
          }}
          onPointerMove={(e) => dragging.current && setFromPointer(e)}
          onPointerUp={() => (dragging.current = false)}
          onPointerCancel={() => (dragging.current = false)}
        >
          <img className="compare-img" src={before.url} alt="" draggable={false} />
          <img className="compare-img compare-after" src={after.url} alt="" draggable={false} style={{ clipPath: `inset(0 0 0 ${split}%)` }} />
          <span className="compare-tag compare-tag-before" style={{ opacity: split > 12 ? 1 : 0 }}>
            Before
          </span>
          <span className="compare-tag compare-tag-after" style={{ opacity: split < 88 ? 1 : 0 }}>
            After
          </span>
          <span className="compare-divider" style={{ left: `${split}%` }} aria-hidden="true">
            <span className="compare-knob" />
          </span>
        </div>
      </div>
      <input
        className="compare-range"
        type="range"
        min={0}
        max={100}
        step={1}
        value={Math.round(split)}
        onChange={(e) => setSplit(Number(e.target.value))}
        aria-label="Divider between before and after"
        aria-valuetext={`${Math.round(split)}% before shown`}
        data-autofocus
      />
      {facts}
    </>
  );
}
