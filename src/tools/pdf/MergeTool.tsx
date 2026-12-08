import { useEffect, useState } from 'react';
import { DropZone } from '../../components/DropZone';
import { Notice } from '../../components/controls';
import { Close, FilePdf } from '../../components/Icons';
import { RunButton } from '../../components/motion';
import { ToolPage, Workspace } from '../../components/ToolPage';
import { mergePdfs } from '../../lib/pdf/build';
import { openPdf, pageThumbnail } from '../../lib/pdf/render';
import { formatBytes } from '../../lib/files';
import { acceptAttr, type ToolDef } from '../registry';
import { DownloadResults, StartOver, errorText, plural, useItems } from '../shared';
import { ReorderList } from './common';

interface PdfInfo {
  pages?: number;
  thumb?: string;
  error?: string;
}

export default function MergeTool({ tool }: { tool: ToolDef }) {
  const { items, setItems, add, remove, clear, rejected } = useItems(tool);
  const [info, setInfo] = useState<Record<string, PdfInfo>>({});
  const [running, setRunning] = useState(0);
  const [result, setResult] = useState<{
    blob: Blob;
    name: string;
    pages: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Page count and first-page preview for each new PDF.
  useEffect(() => {
    for (const item of items) {
      if (info[item.id]) continue;
      setInfo((s) => ({ ...s, [item.id]: {} }));
      (async () => {
        try {
          const doc = await openPdf(item.file);
          const thumb = await pageThumbnail(doc, 1, 104).catch(() => undefined);
          setInfo((s) => ({ ...s, [item.id]: { pages: doc.numPages, thumb } }));
          void doc.loadingTask.destroy();
        } catch (err) {
          setInfo((s) => ({ ...s, [item.id]: { error: errorText(err) } }));
        }
      })();
    }
  }, [items, info]);

  useEffect(() => () => Object.values(info).forEach((i) => i.thumb && URL.revokeObjectURL(i.thumb)), []); // eslint-disable-line react-hooks/exhaustive-deps

  const totalPages = items.reduce((n, i) => n + (info[i.id]?.pages ?? 0), 0);
  const unreadable = items.filter((i) => info[i.id]?.error);

  async function run() {
    setError(null);
    setResult(null);
    setRunning(1);
    try {
      const blob = await mergePdfs(
        items.map((i) => i.file),
        (n) => setRunning(n + 1),
      );
      setResult({ blob, name: 'merged.pdf', pages: totalPages });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setRunning(0);
    }
  }

  const main = (
    <>
      <DropZone
        size={items.length ? 'compact' : 'large'}
        accept={acceptAttr(tool)}
        onFiles={(f) => {
          setResult(null);
          void add(f);
        }}
        title={items.length ? 'Add more PDFs' : 'Drop PDFs here'}
        hint="Add two or more. You can change the order next."
        buttonLabel={items.length ? 'Add PDFs' : 'Choose PDFs'}
      />
      {rejected.map((r) => (
        <Notice key={r} tone="error">
          {r}
        </Notice>
      ))}
      {items.length > 0 && (
        <>
          <div className="list-head">
            <span className="field-label">{items.length > 1 ? 'Drag to set the order' : 'Add at least one more PDF'}</span>
            <button type="button" className="btn btn-quiet btn-small" onClick={clear} disabled={!!running}>
              Clear all
            </button>
          </div>
          <ReorderList
            items={items}
            disabled={!!running}
            onReorder={(next) => {
              setItems(next);
              setResult(null);
            }}
            render={(item) => {
              const i = info[item.id] ?? {};
              return {
                thumb: i.thumb ? <img src={i.thumb} alt="" /> : <FilePdf />,
                name: item.file.name,
                meta: i.error ? (
                  <span className="error">{i.error}</span>
                ) : (
                  <>
                    <span>{i.pages === undefined ? 'Reading…' : plural(i.pages, 'page')}</span>
                    <span>{formatBytes(item.file.size)}</span>
                  </>
                ),
                actions: (
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Remove ${item.file.name}`}
                    disabled={!!running}
                    onClick={() => {
                      remove(item.id);
                      setResult(null);
                    }}
                  >
                    <Close />
                  </button>
                ),
              };
            }}
          />
        </>
      )}
    </>
  );

  const settings = (
    <>
      <h2>Merge</h2>
      <p className="settings-note">
        {items.length > 1
          ? `${plural(items.length, 'PDF')}, ${plural(totalPages, 'page')} in total. Pages keep their size and orientation.`
          : 'Pages keep their size and orientation. Bookmarks and form fields are not carried over.'}
      </p>
      {unreadable.length > 0 && <Notice tone="error">Remove the files that couldn't be read before merging.</Notice>}
      <div className="settings-actions">
        <RunButton
          running={!!running}
          progress={items.length ? (running - 1) / items.length : undefined}
          disabled={items.length < 2 || unreadable.length > 0}
          onClick={run}
          runningLabel={`Adding file ${Math.min(running, items.length)} of ${items.length}…`}
        >
          {items.length > 1 ? `Merge ${plural(items.length, 'PDF')}` : 'Merge PDFs'}
        </RunButton>
        {error && <Notice tone="error">{error}</Notice>}
        {result && (
          <>
            <Notice tone="success">
              {result.name} is ready: {plural(result.pages, 'page')}, {formatBytes(result.blob.size)}.
            </Notice>
            <DownloadResults results={[result]} zipName="" label="Download PDF" />
          </>
        )}
        {items.length > 0 && !running && (
          <StartOver
            onClick={() => {
              clear();
              setResult(null);
            }}
          />
        )}
      </div>
    </>
  );

  return (
    <ToolPage tool={tool}>
      <Workspace main={main} settings={settings} />
    </ToolPage>
  );
}
