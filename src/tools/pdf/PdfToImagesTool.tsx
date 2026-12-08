import { useEffect, useState } from 'react';
import { DropZone } from '../../components/DropZone';
import { FileRow } from '../../components/FileRow';
import { Notice, Segmented, Slider } from '../../components/controls';
import { Close, FilePdf } from '../../components/Icons';
import { RunButton } from '../../components/motion';
import { ToolPage, Workspace } from '../../components/ToolPage';
import { renderPageToBlob } from '../../lib/pdf/render';
import { baseName, formatBytes } from '../../lib/files';
import { acceptAttr, type ToolDef } from '../registry';
import { DownloadResults, StartOver, errorText, plural, useItems } from '../shared';
import { PageGrid, usePdfDoc, useThumbnails } from './common';

type Format = 'image/png' | 'image/jpeg';
type Dpi = '72' | '150' | '300';

export default function PdfToImagesTool({ tool }: { tool: ToolDef }) {
  const { items, add, clear, rejected } = useItems(tool);
  const file = items[0]?.file ?? null;
  const { doc, error: openError } = usePdfDoc(file);
  const thumbs = useThumbnails(doc);
  const count = doc?.numPages ?? 0;

  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [format, setFormat] = useState<Format>('image/png');
  const [dpi, setDpi] = useState<Dpi>('150');
  const [quality, setQuality] = useState(90);
  const [progress, setProgress] = useState(0);
  const [results, setResults] = useState<{ blob: Blob; name: string }[]>([]);
  const [limited, setLimited] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSelected(new Set(Array.from({ length: count }, (_, i) => i + 1)));
    setResults([]);
    setError(null);
  }, [doc, count]);

  const toggle = (p: number) => {
    const next = new Set(selected);
    if (next.has(p)) next.delete(p);
    else next.add(p);
    setSelected(next);
    setResults([]);
  };

  async function run() {
    if (!doc || !file) return;
    setError(null);
    setResults([]);
    setLimited(false);
    const pages = [...selected].sort((a, b) => a - b);
    const out: { blob: Blob; name: string }[] = [];
    const ext = format === 'image/png' ? 'png' : 'jpg';
    try {
      for (let i = 0; i < pages.length; i++) {
        setProgress(i + 1);
        const r = await renderPageToBlob(doc, pages[i], Number(dpi), format, quality / 100);
        if (r.limited) setLimited(true);
        out.push({
          blob: r.blob,
          name: `${baseName(file.name)}-page-${pages[i]}.${ext}`,
        });
      }
      setResults(out);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setProgress(0);
    }
  }

  const totalSize = results.reduce((s, r) => s + r.blob.size, 0);

  const main = (
    <>
      {!file ? (
        <DropZone accept={acceptAttr(tool)} multiple={false} onFiles={add} title="Drop a PDF here" hint="You can choose which pages to save." buttonLabel="Choose a PDF" />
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
      {count > 0 && (
        <>
          <div className="list-head">
            <span className="field-label">
              {selected.size} of {plural(count, 'page')} chosen
            </span>
            <button
              type="button"
              className="btn btn-quiet btn-small"
              onClick={() => {
                setSelected(selected.size === count ? new Set() : new Set(Array.from({ length: count }, (_, i) => i + 1)));
                setResults([]);
              }}
            >
              {selected.size === count ? 'Choose none' : 'Choose all'}
            </button>
          </div>
          <PageGrid count={count} thumbs={thumbs} selected={selected} onToggle={toggle} label="Pages to save" />
        </>
      )}
    </>
  );

  const settings = (
    <>
      <h2>Images</h2>
      <Segmented
        label="Save as"
        value={format}
        onChange={(v) => {
          setFormat(v);
          setResults([]);
        }}
        options={[
          { value: 'image/png', label: 'PNG' },
          { value: 'image/jpeg', label: 'JPG' },
        ]}
        help={format === 'image/png' ? 'Sharpest for text and diagrams.' : 'Smaller files, best for scanned pages and photos.'}
      />
      <Segmented
        label="Resolution"
        value={dpi}
        onChange={(v) => {
          setDpi(v);
          setResults([]);
        }}
        options={[
          { value: '72', label: 'Screen' },
          { value: '150', label: 'Standard' },
          { value: '300', label: 'Print' },
        ]}
        help={`${dpi} dots per inch. An A4 page becomes about ${Math.round(8.27 * Number(dpi))} × ${Math.round(11.69 * Number(dpi))} px.`}
      />
      {format === 'image/jpeg' && (
        <Slider
          label="Quality"
          value={quality}
          onChange={(v) => {
            setQuality(v);
            setResults([]);
          }}
          min={50}
          max={100}
          format={(v) => `${v}%`}
        />
      )}
      <div className="settings-actions">
        <RunButton
          running={!!progress}
          progress={selected.size ? (progress - 1) / selected.size : undefined}
          disabled={!selected.size}
          onClick={run}
          runningLabel={`Saving page ${progress} of ${selected.size}…`}
        >
          {selected.size ? `Save ${plural(selected.size, 'page')} as ${format === 'image/png' ? 'PNG' : 'JPG'}` : 'Choose pages first'}
        </RunButton>
        {error && <Notice tone="error">{error}</Notice>}
        {limited && <Notice>Some pages were saved a little smaller than asked, because the browser limits how big one image can be.</Notice>}
        {results.length > 0 && (
          <>
            <Notice tone="success">
              {plural(results.length, 'image')} ready, {formatBytes(totalSize)} in total.
            </Notice>
            <DownloadResults results={results} zipName={`${baseName(file?.name ?? 'pages')}-images.zip`} label="Download image" />
          </>
        )}
        {file && !progress && <StartOver onClick={clear} />}
      </div>
    </>
  );

  return (
    <ToolPage tool={tool}>
      <Workspace main={main} settings={settings} />
    </ToolPage>
  );
}
