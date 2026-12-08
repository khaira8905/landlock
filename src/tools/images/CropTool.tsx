/** Crop, rotate and flip one image, with shape presets such as passport and 16:9. */
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { DropZone } from '../../components/DropZone';
import { FileRow, Thumb } from '../../components/FileRow';
import { Checkbox, Notice, Segmented } from '../../components/controls';
import { FlipH, FlipV, ImageIcon, RotateLeft, RotateRight, Undo } from '../../components/Icons';
import { RunButton } from '../../components/motion';
import { ToolPage, Workspace } from '../../components/ToolPage';
import { decodeImage } from '../../lib/image/client';
import { canvasToBlob, type OutputType } from '../../lib/image/pipeline';
import {
  CROP_PRESETS,
  describeAspect,
  fitAspect,
  flipRect,
  initialCrop,
  moveCrop,
  orientMatrix,
  orientedSize,
  outputMatrix,
  outputSize,
  resizeCrop,
  rotateBy,
  rotateRect,
  roundRect,
  type Handle,
  type Orientation,
  type Rect,
  type Size,
} from '../../lib/image/crop';
import { baseName, formatBytes, type FileKind } from '../../lib/files';
import { acceptAttr, type ToolDef } from '../registry';
import { DownloadResults, StartOver, errorText, useItems } from '../shared';

type Format = 'auto' | 'image/jpeg' | 'image/png' | 'image/webp';

const PREVIEW_MAX = 1400;
const HANDLES: { id: Handle; label: string }[] = [
  { id: 'nw', label: 'top-left corner' },
  { id: 'n', label: 'top edge' },
  { id: 'ne', label: 'top-right corner' },
  { id: 'e', label: 'right edge' },
  { id: 'se', label: 'bottom-right corner' },
  { id: 's', label: 'bottom edge' },
  { id: 'sw', label: 'bottom-left corner' },
  { id: 'w', label: 'left edge' },
];
const UPRIGHT: Orientation = { rotation: 0, flipH: false, flipV: false };
const EXT: Record<OutputType, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

function autoFormat(kind: FileKind): OutputType {
  if (kind === 'png' || kind === 'gif' || kind === 'svg') return 'image/png';
  if (kind === 'webp') return 'image/webp';
  return 'image/jpeg';
}

interface Result {
  blob: Blob;
  name: string;
  url: string;
  size: Size;
}

export default function CropTool({ tool }: { tool: ToolDef }) {
  const { items, add, clear, rejected } = useItems(tool);
  const item = items[0];
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null);
  const [decodeError, setDecodeError] = useState<string | null>(null);
  const [orientation, setOrientation] = useState<Orientation>(UPRIGHT);
  const [presetId, setPresetId] = useState('free');
  const [turned, setTurned] = useState(false);
  const [exact, setExact] = useState(true);
  const [format, setFormat] = useState<Format>('auto');
  const [crop, setCrop] = useState<Rect>({ x: 0, y: 0, w: 1, h: 1 });
  const [result, setResult] = useState<Result | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [spin, setSpin] = useState({ key: 0, rotate: 0, scaleX: 1, scaleY: 1 });

  const preset = CROP_PRESETS.find((p) => p.id === presetId)!;
  const aspect = preset.aspect ? (turned ? 1 / preset.aspect : preset.aspect) : null;
  const source: Size | null = bitmap ? { w: bitmap.width, h: bitmap.height } : null;
  const bounds: Size | null = source ? orientedSize(source.w, source.h, orientation.rotation) : null;

  // Decode the chosen file once.
  useEffect(() => {
    setBitmap(null);
    setDecodeError(null);
    setResult(null);
    setOrientation(UPRIGHT);
    if (!item) return;
    let cancelled = false;
    let decoded: ImageBitmap | null = null;
    decodeImage(item.file, item.kind)
      .then((b) => {
        decoded = b;
        if (cancelled) b.close();
        else {
          setBitmap(b);
          setCrop(initialCrop({ w: b.width, h: b.height }, aspect));
        }
      })
      .catch((err) => !cancelled && setDecodeError(errorText(err)));
    return () => {
      cancelled = true;
      decoded?.close();
    };
    // Only a new file should start over; the current shape is applied when it decodes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id]);

  // Free the previous result's preview whenever it is replaced or cleared.
  useEffect(() => {
    if (!result) return;
    return () => URL.revokeObjectURL(result.url);
  }, [result]);

  // Any edit makes the previous result stale.
  const edit = useCallback((next: Rect) => {
    setCrop(next);
    setResult(null);
  }, []);

  function choosePreset(id: string) {
    const p = CROP_PRESETS.find((x) => x.id === id)!;
    setPresetId(id);
    setTurned(false);
    if (bounds) edit(initialCrop(bounds, p.aspect));
  }

  function turnFrame() {
    if (!bounds || !aspect) return;
    setTurned((t) => !t);
    edit(initialCrop(bounds, 1 / aspect));
  }

  function rotate(dir: 1 | -1) {
    if (!bounds) return;
    const next = {
      ...orientation,
      rotation: rotateBy(orientation.rotation, dir),
    };
    const nextBounds: Size = { w: bounds.h, h: bounds.w };
    setOrientation(next);
    edit(fitAspect(rotateRect(crop, bounds, dir), aspect, nextBounds));
    setSpin((s) => ({
      key: s.key + 1,
      rotate: -90 * dir,
      scaleX: 1,
      scaleY: 1,
    }));
  }

  function flip(axis: 'h' | 'v') {
    if (!bounds) return;
    setOrientation((o) => (axis === 'h' ? { ...o, flipH: !o.flipH } : { ...o, flipV: !o.flipV }));
    edit(flipRect(crop, bounds, axis));
    setSpin((s) => ({
      key: s.key + 1,
      rotate: 0,
      scaleX: axis === 'h' ? -1 : 1,
      scaleY: axis === 'v' ? -1 : 1,
    }));
  }

  function reset() {
    if (!source) return;
    setOrientation(UPRIGHT);
    edit(initialCrop(source, aspect));
    setSpin((s) => ({ key: s.key + 1, rotate: 0, scaleX: 1, scaleY: 1 }));
  }

  const exactSize = preset.exact && exact ? (turned ? { w: preset.exact.h, h: preset.exact.w } : preset.exact) : undefined;
  const rounded = bounds ? roundRect(crop, bounds) : crop;
  const out = outputSize(rounded, exactSize);
  const outType: OutputType = format === 'auto' ? autoFormat(item?.kind ?? 'jpeg') : format;

  async function run() {
    if (!bitmap || !source || !bounds || !item) return;
    setRunning(true);
    setError(null);
    try {
      const native = outputSize(rounded);
      let canvas = document.createElement('canvas');
      canvas.width = native.w;
      canvas.height = native.h;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('The browser could not create a drawing surface.');
      if (outType === 'image/jpeg') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, native.w, native.h);
      }
      ctx.imageSmoothingQuality = 'high';
      ctx.setTransform(...outputMatrix(source, orientation, rounded, native));
      ctx.drawImage(bitmap, 0, 0);
      if (native.w !== out.w || native.h !== out.h) canvas = downscale(canvas, out);
      const blob = await canvasToBlob(canvas, outType, outType === 'image/png' ? undefined : 0.92);
      const name = `${baseName(item.file.name)}-cropped.${EXT[outType]}`;
      setResult({ blob, name, url: URL.createObjectURL(blob), size: out });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setRunning(false);
    }
  }

  const main = (
    <>
      {!item && (
        <DropZone
          accept={acceptAttr(tool)}
          onFiles={add}
          multiple={false}
          pasteImages
          title="Drop a photo here"
          hint="Crop it, turn it or flip it. JPG, PNG, WebP, HEIC and more."
          buttonLabel="Choose a photo"
        />
      )}
      {rejected.map((r) => (
        <Notice key={r} tone="error">
          {r}
        </Notice>
      ))}
      {decodeError && <Notice tone="error">{decodeError}</Notice>}
      {item && !bitmap && !decodeError && (
        <div className="crop-loading panel">
          <span className="spinner" aria-hidden="true" /> Opening {item.file.name}…
        </div>
      )}
      {bitmap && bounds && <CropStage bitmap={bitmap} orientation={orientation} bounds={bounds} crop={crop} aspect={aspect} onChange={edit} spin={spin} />}
      {bitmap && (
        <p className="crop-readout" aria-live="polite">
          <span>
            Crop {rounded.w} × {rounded.h} px
          </span>
          <span>{describeAspect(rounded.w, rounded.h)}</span>
          {(out.w !== rounded.w || out.h !== rounded.h) && (
            <span>
              Saved at {out.w} × {out.h} px
            </span>
          )}
        </p>
      )}
      {result && (
        <ul className="file-list">
          <FileRow
            name={result.name}
            status="done"
            thumb={<Thumb url={result.url} fallback={<ImageIcon />} />}
            meta={
              <>
                <span>
                  {result.size.w} × {result.size.h} px
                </span>
                <span>{formatBytes(result.blob.size)}</span>
              </>
            }
            actions={null}
          />
        </ul>
      )}
    </>
  );

  const settings = (
    <>
      <h2>Shape</h2>
      <Segmented label="Crop shape" hideLabel value={presetId} options={CROP_PRESETS.map((p) => ({ value: p.id, label: p.label }))} onChange={choosePreset} />
      {preset.turnable && (
        <button type="button" className="btn btn-quiet btn-small turn-frame" onClick={turnFrame} disabled={!bitmap}>
          <RotateRight /> {turned ? `Back to ${preset.label}` : `Turn to ${preset.label.split(':').reverse().join(':')}`}
        </button>
      )}
      {preset.note && <p className="settings-note">{preset.note}</p>}
      {preset.exact && (
        <Checkbox
          checked={exact}
          onChange={(v) => {
            setExact(v);
            setResult(null);
          }}
          label={`Save at exactly ${preset.exact.w} × ${preset.exact.h} px (300 dpi)`}
        />
      )}

      <h2>Turn and flip</h2>
      <div className="icon-row" role="group" aria-label="Turn and flip">
        <button type="button" className="tool-btn" onClick={() => rotate(-1)} disabled={!bitmap}>
          <RotateLeft /> <span>Left</span>
        </button>
        <button type="button" className="tool-btn" onClick={() => rotate(1)} disabled={!bitmap}>
          <RotateRight /> <span>Right</span>
        </button>
        <button type="button" className="tool-btn" aria-pressed={orientation.flipH} onClick={() => flip('h')} disabled={!bitmap}>
          <FlipH /> <span>Mirror</span>
        </button>
        <button type="button" className="tool-btn" aria-pressed={orientation.flipV} onClick={() => flip('v')} disabled={!bitmap}>
          <FlipV /> <span>Upside down</span>
        </button>
      </div>

      <Segmented<Format>
        label="Save as"
        value={format}
        onChange={(v) => {
          setFormat(v);
          setResult(null);
        }}
        options={[
          { value: 'auto', label: 'Same' },
          { value: 'image/jpeg', label: 'JPG' },
          { value: 'image/png', label: 'PNG' },
          { value: 'image/webp', label: 'WebP' },
        ]}
        help={format === 'auto' && item ? `Saves as ${EXT[outType].toUpperCase()}.` : undefined}
      />

      <div className="settings-actions">
        {error && <Notice tone="error">{error}</Notice>}
        <RunButton running={running} disabled={!bitmap || !!result} onClick={run} runningLabel="Cropping…">
          {result ? 'Cropped' : 'Crop image'}
        </RunButton>
        {result && !running && <DownloadResults results={[result]} zipName="cropped.zip" />}
        {bitmap && (
          <button type="button" className="btn btn-quiet" onClick={reset}>
            <Undo /> Reset crop and turns
          </button>
        )}
        {item && !running && <StartOver onClick={clear} />}
      </div>
    </>
  );

  return (
    <ToolPage tool={tool}>
      <Workspace main={main} settings={settings} />
    </ToolPage>
  );
}

/** Halves the image until it is close to the target, then draws the final size. */
function downscale(canvas: HTMLCanvasElement, target: Size): HTMLCanvasElement {
  let src = canvas;
  while (src.width / 2 >= target.w && src.height / 2 >= target.h) {
    const next = document.createElement('canvas');
    next.width = Math.round(src.width / 2);
    next.height = Math.round(src.height / 2);
    const c = next.getContext('2d')!;
    c.imageSmoothingQuality = 'high';
    c.drawImage(src, 0, 0, next.width, next.height);
    src = next;
  }
  const out = document.createElement('canvas');
  out.width = target.w;
  out.height = target.h;
  const c = out.getContext('2d')!;
  c.imageSmoothingQuality = 'high';
  c.drawImage(src, 0, 0, target.w, target.h);
  return out;
}

interface StageProps {
  bitmap: ImageBitmap;
  orientation: Orientation;
  bounds: Size;
  crop: Rect;
  aspect: number | null;
  onChange: (r: Rect) => void;
  spin: { key: number; rotate: number; scaleX: number; scaleY: number };
}

/** The image with a draggable crop frame over it. */
function CropStage({ bitmap, orientation, bounds, crop, aspect, onChange, spin }: StageProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    kind: 'move' | Handle;
    x: number;
    y: number;
    start: Rect;
    scale: number;
  } | null>(null);
  const [dragging, setDragging] = useState(false);
  const reduce = useReducedMotion();

  // Draw the turned and flipped image at a size that suits the screen.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const s = Math.min(1, PREVIEW_MAX / Math.max(bounds.w, bounds.h));
    canvas.width = Math.max(1, Math.round(bounds.w * s));
    canvas.height = Math.max(1, Math.round(bounds.h * s));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingQuality = 'high';
    const [a, b, c, d, e, f] = orientMatrix(bitmap.width, bitmap.height, orientation);
    ctx.setTransform(a * s, b * s, c * s, d * s, e * s, f * s);
    ctx.drawImage(bitmap, 0, 0);
  }, [bitmap, orientation, bounds.w, bounds.h, spin.key]);

  const pct = useMemo(
    () => ({
      left: `${(crop.x / bounds.w) * 100}%`,
      top: `${(crop.y / bounds.h) * 100}%`,
      width: `${(crop.w / bounds.w) * 100}%`,
      height: `${(crop.h / bounds.h) * 100}%`,
    }),
    [crop, bounds],
  );

  function begin(kind: 'move' | Handle, e: PointerEvent<HTMLElement>) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = frameRef.current!.getBoundingClientRect();
    drag.current = {
      kind,
      x: e.clientX,
      y: e.clientY,
      start: crop,
      scale: bounds.w / rect.width,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
  }

  function moveTo(e: PointerEvent<HTMLElement>) {
    const d = drag.current;
    if (!d) return;
    const dx = (e.clientX - d.x) * d.scale;
    const dy = (e.clientY - d.y) * d.scale;
    onChange(d.kind === 'move' ? moveCrop(d.start, dx, dy, bounds) : resizeCrop(d.start, d.kind, dx, dy, bounds, aspect));
  }

  function end() {
    drag.current = null;
    setDragging(false);
  }

  function nudge(kind: 'move' | Handle, e: KeyboardEvent<HTMLElement>) {
    const dir: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const v = dir[e.key];
    if (!v) return;
    e.preventDefault();
    e.stopPropagation();
    const step = (e.shiftKey ? 0.1 : 0.01) * Math.max(bounds.w, bounds.h);
    const dx = v[0] * step;
    const dy = v[1] * step;
    onChange(kind === 'move' ? moveCrop(crop, dx, dy, bounds) : resizeCrop(crop, kind, dx, dy, bounds, aspect));
  }

  return (
    <div className="crop-stage panel">
      <motion.div
        key={spin.key}
        className="crop-frame"
        ref={frameRef}
        initial={
          reduce || spin.key === 0
            ? false
            : {
                rotate: spin.rotate,
                scaleX: spin.scaleX,
                scaleY: spin.scaleY,
                opacity: 0.6,
              }
        }
        animate={{ rotate: 0, scaleX: 1, scaleY: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 260, damping: 28 }}
      >
        <canvas ref={canvasRef} className="crop-image" aria-hidden="true" />
        <div
          className="crop-box"
          data-dragging={dragging}
          style={pct}
          tabIndex={0}
          role="group"
          aria-label="Crop area. Drag it, or use the arrow keys to move it. Hold Shift to move further."
          onPointerDown={(e) => begin('move', e)}
          onPointerMove={moveTo}
          onPointerUp={end}
          onPointerCancel={end}
          onKeyDown={(e) => nudge('move', e)}
        >
          <span className="crop-grid" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </span>
          {HANDLES.map((h) => (
            <button
              key={h.id}
              type="button"
              className={`crop-handle crop-handle-${h.id}`}
              aria-label={`Resize from the ${h.label}. Use the arrow keys.`}
              onPointerDown={(e) => begin(h.id, e)}
              onPointerMove={moveTo}
              onPointerUp={end}
              onPointerCancel={end}
              onKeyDown={(e) => nudge(h.id, e)}
            />
          ))}
        </div>
      </motion.div>
    </div>
  );
}
