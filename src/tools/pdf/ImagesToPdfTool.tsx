import { useState } from 'react';
import { DropZone } from '../../components/DropZone';
import { Thumb } from '../../components/FileRow';
import { Notice, Segmented } from '../../components/controls';
import { Close, ImageIcon } from '../../components/Icons';
import { RunButton } from '../../components/motion';
import { ToolPage, Workspace } from '../../components/ToolPage';
import { imagesToPdf, type PageOrientation, type PageSize } from '../../lib/pdf/build';
import { baseName, formatBytes, KIND_LABEL } from '../../lib/files';
import { acceptAttr, type ToolDef } from '../registry';
import { DownloadResults, StartOver, errorText, plural, useItems } from '../shared';
import { ReorderList } from './common';

type Margin = 'none' | 'small' | 'large';
const MARGIN_PT: Record<Margin, number> = { none: 0, small: 18, large: 36 };

export default function ImagesToPdfTool({ tool }: { tool: ToolDef }) {
  const { items, setItems, add, remove, clear, rejected } = useItems(tool);
  const [pageSize, setPageSize] = useState<PageSize>('a4');
  const [orientation, setOrientation] = useState<PageOrientation>('auto');
  const [margin, setMargin] = useState<Margin>('small');
  const [running, setRunning] = useState(0);
  const [result, setResult] = useState<{
    blob: Blob;
    name: string;
    pages: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setError(null);
    setResult(null);
    setRunning(1);
    try {
      const blob = await imagesToPdf(
        items.map((i) => i.file),
        { pageSize, orientation, margin: MARGIN_PT[margin] },
        (n) => setRunning(n + 1),
      );
      const name = items.length === 1 ? `${baseName(items[0].file.name)}.pdf` : `${baseName(items[0].file.name)}-and-${items.length - 1}-more.pdf`;
      setResult({ blob, name, pages: items.length });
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
        pasteImages
        title={items.length ? 'Add more images' : 'Drop images here'}
        hint="Each image becomes one page. You can change the order next."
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
            <span className="field-label">{items.length > 1 ? 'Drag to set the page order' : '1 page'}</span>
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
            render={(item, index) => ({
              thumb: <Thumb url={item.url} fallback={<ImageIcon />} />,
              name: item.file.name,
              meta: (
                <>
                  <span>Page {index + 1}</span>
                  <span>{KIND_LABEL[item.kind]}</span>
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
            })}
          />
        </>
      )}
    </>
  );

  const settings = (
    <>
      <h2>Pages</h2>
      <Segmented
        label="Page size"
        value={pageSize}
        onChange={(v) => {
          setPageSize(v);
          setResult(null);
        }}
        options={[
          { value: 'a4', label: 'A4' },
          { value: 'letter', label: 'Letter' },
          { value: 'image', label: 'Same as image' },
        ]}
      />
      {pageSize !== 'image' && (
        <Segmented
          label="Orientation"
          value={orientation}
          onChange={(v) => {
            setOrientation(v);
            setResult(null);
          }}
          options={[
            { value: 'auto', label: 'Match image' },
            { value: 'portrait', label: 'Portrait' },
            { value: 'landscape', label: 'Landscape' },
          ]}
        />
      )}
      <Segmented
        label="Margin"
        value={margin}
        onChange={(v) => {
          setMargin(v);
          setResult(null);
        }}
        options={[
          { value: 'none', label: 'None' },
          { value: 'small', label: 'Small' },
          { value: 'large', label: 'Large' },
        ]}
      />
      <p className="settings-note">Location and camera details are removed from photos before they go into the PDF.</p>
      <div className="settings-actions">
        <RunButton
          running={!!running}
          progress={items.length ? (running - 1) / items.length : undefined}
          disabled={!items.length}
          onClick={run}
          runningLabel={`Adding page ${Math.min(running, items.length)} of ${items.length}…`}
        >
          {items.length ? `Create PDF from ${plural(items.length, 'image')}` : 'Create PDF'}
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
