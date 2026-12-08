/** Convert, Compress and Resize: one batch pipeline with different settings. */
import { useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { DropZone } from '../../components/DropZone';
import { FileRow, Thumb } from '../../components/FileRow';
import { Checkbox, Field, Notice, NumberInput, Presets, Segmented, Select, Slider } from '../../components/controls';
import { Close, Compare, Download, ImageIcon } from '../../components/Icons';
import { CompareDialog } from '../../components/CompareDialog';
import { CountUp, RunButton } from '../../components/motion';
import { ToolPage, Workspace } from '../../components/ToolPage';
import { processImage } from '../../lib/image/client';
import type { ImageJobOptions, OutputType } from '../../lib/image/pipeline';
import type { FitMode, ResizeSpec } from '../../lib/image/resize';
import { baseName, downloadBlob, formatBytes, KIND_LABEL, MIME_EXTENSION, percentChange, type FileKind } from '../../lib/files';
import { acceptAttr, type ToolDef } from '../registry';
import { DownloadResults, StartOver, errorText, plural, useItems, type Item } from '../shared';

type FormatChoice = 'same' | OutputType;
type ResizeMode = 'exact' | 'width' | 'percent' | 'fit';
type CompressMode = 'limit' | 'quality';

const FORMAT_OPTIONS: { value: OutputType; label: string }[] = [
  { value: 'image/jpeg', label: 'JPG' },
  { value: 'image/png', label: 'PNG' },
  { value: 'image/webp', label: 'WebP' },
];

/** "Same as original" falls back to JPG for formats the browser can't write. */
function outputFor(kind: FileKind, choice: FormatChoice): OutputType {
  if (choice !== 'same') return choice;
  if (kind === 'png' || kind === 'gif' || kind === 'svg') return 'image/png';
  if (kind === 'webp') return 'image/webp';
  return 'image/jpeg';
}

const SIZE_PRESETS = [20, 50, 100, 200, 500, 1024].map((kb) => ({
  label: kb >= 1024 ? `${kb / 1024} MB` : `${kb} KB`,
  value: kb,
}));
const DIM_PRESETS: { label: string; value: readonly [number, number] }[] = [
  { label: 'Square 1080', value: [1080, 1080] as const },
  { label: 'HD 1920 × 1080', value: [1920, 1080] as const },
  { label: 'Passport 35 × 45 mm at 300 dpi', value: [413, 531] as const },
  { label: 'Thumbnail 300', value: [300, 300] as const },
];

function SizeLimitInput({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <>
      <div className="input-unit">
        <input
          className="input"
          type="number"
          min={1}
          value={Number.isFinite(value) ? value : ''}
          aria-label="Size limit in KB"
          aria-invalid={!(value >= 1)}
          onChange={(e) => onChange(e.target.value === '' ? NaN : Number(e.target.value))}
        />
        <span>KB</span>
      </div>
      <Presets label="Common limits" items={SIZE_PRESETS} isActive={(v) => v === value} onPick={onChange} />
    </>
  );
}

export default function ImageBatchTool({ tool }: { tool: ToolDef }) {
  const variant = tool.id as 'convert' | 'compress' | 'resize';
  const { items, add, update, remove, clear, rejected } = useItems(tool);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [comparing, setComparing] = useState<string | null>(null);
  const [batch, setBatch] = useState(0);

  // Convert
  const [convertTo, setConvertTo] = useState<OutputType>('image/jpeg');
  const [quality, setQuality] = useState(90);
  // Compress
  const [compressMode, setCompressMode] = useState<CompressMode>('limit');
  const [limitKb, setLimitKb] = useState(100);
  const [compressQuality, setCompressQuality] = useState(70);
  const [format, setFormat] = useState<FormatChoice>('same');
  // Resize
  const [resizeMode, setResizeMode] = useState<ResizeMode>('exact');
  const [width, setWidth] = useState(1080);
  const [height, setHeight] = useState(1080);
  const [fit, setFit] = useState<FitMode>('cover');
  const [padColor, setPadColor] = useState('#ffffff');
  const [percent, setPercent] = useState(50);
  const [limitOn, setLimitOn] = useState(false);

  const validDim = (n: number) => Number.isFinite(n) && n >= 1 && n <= 16384;
  const validLimit = Number.isFinite(limitKb) && limitKb >= 1;
  const settingsValid =
    variant === 'resize'
      ? (resizeMode === 'width' ? validDim(width) : resizeMode === 'percent' ? true : validDim(width) && validDim(height)) && (!limitOn || validLimit)
      : variant === 'compress' && compressMode === 'limit'
        ? validLimit
        : true;

  function optionsFor(item: Item): ImageJobOptions {
    if (variant === 'convert') {
      return {
        output: convertTo,
        quality: quality / 100,
        resize: { mode: 'none' },
        background: '#ffffff',
      };
    }
    const output = outputFor(item.kind, format);
    if (variant === 'compress') {
      return compressMode === 'limit'
        ? {
            output,
            quality: 0.92,
            targetBytes: limitKb * 1024,
            resize: { mode: 'none' },
            background: '#ffffff',
          }
        : {
            output,
            quality: compressQuality / 100,
            resize: { mode: 'none' },
            background: '#ffffff',
          };
    }
    const resize: ResizeSpec =
      resizeMode === 'exact'
        ? { mode: 'exact', width, height, fit }
        : resizeMode === 'width'
          ? { mode: 'width', width }
          : resizeMode === 'percent'
            ? { mode: 'percent', percent }
            : { mode: 'fit', maxWidth: width, maxHeight: height };
    return {
      output,
      quality: 0.9,
      targetBytes: limitOn ? limitKb * 1024 : undefined,
      resize,
      background: resizeMode === 'exact' && fit === 'contain' ? padColor : '#ffffff',
    };
  }

  function outputName(item: Item, output: OutputType, w: number, h: number) {
    const ext = MIME_EXTENSION[output];
    const base = baseName(item.file.name);
    if (variant === 'resize') return `${base}-${w}x${h}.${ext}`;
    if (variant === 'compress') return `${base}-small.${ext}`;
    return item.file.name.toLowerCase().endsWith(`.${ext}`) ? `${base}-converted.${ext}` : `${base}.${ext}`;
  }

  async function run() {
    setRunning(true);
    setProgress(0);
    const queue = [...items];
    for (let n = 0; n < queue.length; n++) {
      const item = queue[n];
      update(item.id, { status: 'working', error: undefined });
      try {
        const options = optionsFor(item);
        const r = await processImage(item.file, options);
        const notes: string[] = [];
        if (r.quality !== undefined && options.output !== 'image/png' && variant !== 'convert') notes.push(`quality ${Math.round(r.quality * 100)}%`);
        if (r.scaledBy !== undefined && r.scaledBy < 0.999) notes.push('made smaller to fit the limit');
        if (r.reachedTarget === false) notes.push(`couldn't get under ${formatBytes(options.targetBytes ?? 0)}`);
        update(item.id, {
          status: 'done',
          result: {
            blob: r.blob,
            name: outputName(item, options.output, r.width, r.height),
            url: URL.createObjectURL(r.blob),
            width: r.width,
            height: r.height,
            note: notes.join(', '),
          },
        });
      } catch (err) {
        update(item.id, { status: 'error', error: errorText(err) });
      }
      setProgress(n + 1);
    }
    setRunning(false);
    setBatch((b) => b + 1);
  }

  const compareItem = items.find((i) => i.id === comparing && i.result);
  const done = items.filter((i) => i.status === 'done' && i.result);
  const verb = variant === 'convert' ? 'Convert' : variant === 'compress' ? 'Compress' : 'Resize';
  const totalBefore = done.reduce((s, i) => s + i.file.size, 0);
  const totalAfter = done.reduce((s, i) => s + (i.result?.blob.size ?? 0), 0);
  const change = percentChange(totalBefore, totalAfter);

  const main = (
    <>
      <DropZone
        size={items.length ? 'compact' : 'large'}
        accept={acceptAttr(tool)}
        onFiles={add}
        pasteImages
        title={items.length ? 'Add more images' : 'Drop images here'}
        hint="Or paste one with Ctrl+V. Images stay on this device."
        buttonLabel={items.length ? 'Add images' : 'Choose images'}
      />
      {rejected.map((r) => (
        <Notice key={r} tone="error">
          {r}
        </Notice>
      ))}
      {items.length > 0 && (
        <>
          <div className="list-head">
            <span className="field-label">{plural(items.length, 'image')}</span>
            <button type="button" className="btn btn-quiet btn-small" onClick={clear} disabled={running}>
              Clear all
            </button>
          </div>
          <ul className="file-list">
            <AnimatePresence initial={false}>
              {items.map((item, index) => (
                <FileRow
                  key={item.id}
                  index={index}
                  name={item.result?.name ?? item.file.name}
                  status={item.status}
                  thumb={
                    <Thumb
                      url={item.result?.url ?? item.url}
                      fallback={<ImageIcon />}
                      onSize={(w, h) => {
                        if (!item.width && !item.result) update(item.id, { width: w, height: h });
                      }}
                    />
                  }
                  meta={<ItemMeta item={item} />}
                  actions={
                    <>
                      {item.status === 'done' && item.result && (
                        <>
                          <button type="button" className="btn btn-quiet btn-small" onClick={() => setComparing(item.id)} aria-label={`Compare ${item.result.name} with the original`}>
                            <Compare /> <span className="hide-narrow">Compare</span>
                          </button>
                          <button type="button" className="btn btn-secondary btn-small" onClick={() => downloadBlob(item.result!.blob, item.result!.name)}>
                            <Download /> <span className="hide-narrow">Download</span>
                          </button>
                        </>
                      )}
                      {item.status !== 'working' && (
                        <button type="button" className="icon-btn" aria-label={`Remove ${item.file.name}`} onClick={() => remove(item.id)} disabled={running}>
                          <Close />
                        </button>
                      )}
                    </>
                  }
                />
              ))}
            </AnimatePresence>
          </ul>
        </>
      )}
      {compareItem?.result && <CompareDialog open onClose={() => setComparing(null)} file={compareItem.file} kind={compareItem.kind} originalUrl={compareItem.url} result={compareItem.result} />}
    </>
  );

  const settings = (
    <>
      <h2>Settings</h2>
      {variant === 'convert' && (
        <>
          <Segmented
            label="Convert to"
            value={convertTo}
            onChange={setConvertTo}
            options={FORMAT_OPTIONS}
            help={
              convertTo === 'image/jpeg'
                ? 'Transparent areas become white, since JPG has no transparency.'
                : convertTo === 'image/png'
                  ? 'PNG keeps every pixel exactly, so files can be large.'
                  : 'WebP is small and widely supported, but some older apps can’t open it.'
            }
          />
          {convertTo !== 'image/png' && <Slider label="Quality" value={quality} onChange={setQuality} min={40} max={100} format={(v) => `${v}%`} />}
        </>
      )}

      {variant === 'compress' && (
        <>
          <Segmented
            label="How to compress"
            value={compressMode}
            onChange={setCompressMode}
            options={[
              { value: 'limit', label: 'Size limit' },
              { value: 'quality', label: 'Quality' },
            ]}
          />
          {compressMode === 'limit' ? (
            <Field label="Keep each image under" help="Quality is lowered first. If that isn't enough, the image is made smaller.">
              <SizeLimitInput value={limitKb} onChange={setLimitKb} />
            </Field>
          ) : (
            <Slider label="Quality" value={compressQuality} onChange={setCompressQuality} min={10} max={95} format={(v) => `${v}%`} help="Around 70% looks the same as the original for most photos." />
          )}
          <Select
            label="Save as"
            value={format}
            onChange={setFormat}
            options={[
              {
                value: 'same' as FormatChoice,
                label: 'Same type as the original',
              },
              ...FORMAT_OPTIONS,
            ]}
          />
          {(format === 'image/png' || (format === 'same' && items.some((i) => outputFor(i.kind, 'same') === 'image/png'))) && (
            <Notice>PNG has no quality setting, so PNGs only get smaller by shrinking. Choose JPG or WebP for much smaller files.</Notice>
          )}
        </>
      )}

      {variant === 'resize' && (
        <>
          <Segmented
            label="Resize by"
            value={resizeMode}
            onChange={setResizeMode}
            options={[
              { value: 'exact', label: 'Exact' },
              { value: 'width', label: 'Width' },
              { value: 'percent', label: 'Percent' },
              { value: 'fit', label: 'Fit in' },
            ]}
          />
          {resizeMode === 'exact' && (
            <>
              <div className="field-row">
                <NumberInput label="Width" value={width} onChange={setWidth} unit="px" max={16384} />
                <NumberInput label="Height" value={height} onChange={setHeight} unit="px" max={16384} />
              </div>
              <Presets
                label="Common sizes"
                items={DIM_PRESETS}
                isActive={(v) => v[0] === width && v[1] === height}
                onPick={(v) => {
                  setWidth(v[0]);
                  setHeight(v[1]);
                }}
              />
              <Segmented
                label="If the shape is different"
                value={fit}
                onChange={setFit}
                options={[
                  { value: 'cover', label: 'Crop' },
                  { value: 'contain', label: 'Add border' },
                  { value: 'stretch', label: 'Stretch' },
                ]}
                help={
                  fit === 'cover'
                    ? 'Fills the size and trims the edges evenly.'
                    : fit === 'contain'
                      ? 'Shows the whole image with a border around it.'
                      : 'Fills the size exactly; the image may look squashed.'
                }
              />
              {fit === 'contain' && (
                <Field label="Border colour">
                  <input type="color" value={padColor} onChange={(e) => setPadColor(e.target.value)} className="input" style={{ padding: 4, height: 42 }} aria-label="Border colour" />
                </Field>
              )}
            </>
          )}
          {resizeMode === 'width' && <NumberInput label="Width" value={width} onChange={setWidth} unit="px" max={16384} />}
          {resizeMode === 'percent' && <Slider label="Scale" value={percent} onChange={setPercent} min={5} max={200} step={5} format={(v) => `${v}%`} />}
          {resizeMode === 'fit' && (
            <>
              <div className="field-row">
                <NumberInput label="Max width" value={width} onChange={setWidth} unit="px" max={16384} />
                <NumberInput label="Max height" value={height} onChange={setHeight} unit="px" max={16384} />
              </div>
              <p className="field-help">Images already smaller than this stay as they are.</p>
            </>
          )}
          <Select
            label="Save as"
            value={format}
            onChange={setFormat}
            options={[
              {
                value: 'same' as FormatChoice,
                label: 'Same type as the original',
              },
              ...FORMAT_OPTIONS,
            ]}
          />
          <Checkbox label="Also keep each file under a size limit" checked={limitOn} onChange={setLimitOn} />
          {limitOn && (
            <Field label="Size limit">
              <SizeLimitInput value={limitKb} onChange={setLimitKb} />
            </Field>
          )}
        </>
      )}

      <div className="settings-actions">
        <RunButton
          running={running}
          progress={items.length ? progress / items.length : undefined}
          disabled={!items.length || !settingsValid}
          onClick={run}
          runningLabel={`Working… ${progress} of ${items.length}`}
        >
          {items.length ? `${verb} ${plural(items.length, 'image')}` : `${verb} images`}
        </RunButton>
        {done.length > 0 && !running && <DownloadResults results={done.map((i) => i.result!)} zipName={`${variant}-images.zip`} />}
        {done.length > 0 && !running && (
          <p className="totals" aria-live="polite">
            <span>
              <span className="totals-label">Before</span>
              <span className="num">{formatBytes(totalBefore)}</span>
            </span>
            <span aria-hidden="true" className="totals-arrow">
              →
            </span>
            <span>
              <span className="totals-label">After</span>
              <CountUp key={batch} from={totalBefore} to={totalAfter} format={formatBytes} />
            </span>
            <span className="delta num" data-up={change >= 0}>
              {change > 0 ? '+' : ''}
              {change}%
            </span>
          </p>
        )}
        {done.length > 0 && !running && <p className="settings-note">Compare shows any image next to its original.</p>}
        {items.length > 0 && !running && <StartOver onClick={clear} />}
      </div>
    </>
  );

  return (
    <ToolPage tool={tool}>
      <Workspace main={main} settings={settings} />
    </ToolPage>
  );
}

function ItemMeta({ item }: { item: Item }) {
  if (item.status === 'error') return <span className="error">{item.error}</span>;
  if (item.status === 'done' && item.result) {
    const change = percentChange(item.file.size, item.result.blob.size);
    return (
      <>
        <span>{formatBytes(item.file.size)} before</span>
        <span className="after">{formatBytes(item.result.blob.size)}</span>
        <span className="delta" data-up={change >= 0}>
          {change > 0 ? '+' : ''}
          {change}%
        </span>
        {item.result.width && (
          <span>
            {item.result.width} × {item.result.height} px
          </span>
        )}
        {item.result.note && <span className="note">{item.result.note}</span>}
      </>
    );
  }
  return (
    <>
      <span>{KIND_LABEL[item.kind]}</span>
      {item.width && (
        <span>
          {item.width} × {item.height} px
        </span>
      )}
      <span>{formatBytes(item.file.size)}</span>
    </>
  );
}
