import { useEffect, useState } from 'react';
import { DropZone } from '../../components/DropZone';
import { FileRow } from '../../components/FileRow';
import { Notice, Segmented } from '../../components/controls';
import { Check, Close, Copy, Doc, Download } from '../../components/Icons';
import { ToolPage, Workspace } from '../../components/ToolPage';
import { baseName, downloadBlob, formatBytes } from '../../lib/files';
import { convertDocx, standaloneHtml, type DocxResult } from '../../lib/word/docx';
import { acceptAttr, type ToolDef } from '../registry';
import { StartOver, errorText, plural, useItems } from '../shared';

type View = 'formatted' | 'text';

export default function WordTool({ tool }: { tool: ToolDef }) {
  const { items, add, clear, rejected } = useItems(tool);
  const file = items[0]?.file ?? null;
  const [result, setResult] = useState<DocxResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<View>('formatted');
  const [copied, setCopied] = useState(false);
  const [showWarnings, setShowWarnings] = useState(false);

  useEffect(() => {
    setResult(null);
    setError(null);
    setShowWarnings(false);
    if (!file) return;
    let cancelled = false;
    convertDocx(file).then(
      (r) => !cancelled && setResult(r),
      (err) => !cancelled && setError(errorText(err)),
    );
    return () => {
      cancelled = true;
    };
  }, [file]);

  const words = result ? (result.text.match(/\S+/g) ?? []).length : 0;
  const name = file ? baseName(file.name) : 'document';

  async function copyText() {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Your browser blocked copying. Select the text and copy it yourself.');
    }
  }

  const main = (
    <>
      {!file ? (
        <DropZone accept={acceptAttr(tool)} multiple={false} onFiles={add} title="Drop a .docx file here" hint="The preview shows up right away." buttonLabel="Choose a Word file" />
      ) : (
        <ul className="file-list">
          <FileRow
            name={file.name}
            status={error ? 'error' : result ? 'done' : 'working'}
            thumb={<Doc />}
            meta={
              <>
                <span>{result ? plural(words, 'word') : error ? 'Could not read' : 'Reading…'}</span>
                <span>{formatBytes(file.size)}</span>
                {result && result.imageCount > 0 && <span>{plural(result.imageCount, 'picture')}</span>}
              </>
            }
            actions={
              <button type="button" className="icon-btn" aria-label="Choose a different file" onClick={clear}>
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
      {error && <Notice tone="error">{error}</Notice>}
      {result && (
        <div className="panel">
          <div className="tabs">
            <Segmented
              label="Preview"
              hideLabel
              value={view}
              onChange={setView}
              options={[
                { value: 'formatted', label: 'Formatted' },
                { value: 'text', label: 'Plain text' },
              ]}
            />
            <button type="button" className="btn btn-quiet btn-small" onClick={copyText}>
              {copied ? <Check /> : <Copy />} {copied ? 'Copied' : 'Copy text'}
            </button>
          </div>
          {view === 'formatted' ? (
            <article className="doc-preview" dangerouslySetInnerHTML={{ __html: result.html || '<p><em>This document has no text.</em></p>' }} />
          ) : (
            <div className="doc-preview">
              <pre>{result.text}</pre>
            </div>
          )}
        </div>
      )}
    </>
  );

  const settings = (
    <>
      <h2>Save</h2>
      <p className="settings-note">The web page keeps headings, lists, tables, links and pictures. Fonts, colours and page layout are left behind.</p>
      <div className="settings-actions">
        <button
          type="button"
          className="btn btn-primary btn-wide"
          disabled={!result}
          onClick={() => result && downloadBlob(new Blob([standaloneHtml(name, result.html)], { type: 'text/html;charset=utf-8' }), `${name}.html`)}
        >
          <Download /> Save as web page (.html)
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-wide"
          disabled={!result}
          onClick={() => result && downloadBlob(new Blob([result.text], { type: 'text/plain;charset=utf-8' }), `${name}.txt`)}
        >
          <Download /> Save as plain text (.txt)
        </button>
        {result && result.warnings.length > 0 && (
          <div className="warnings">
            <button type="button" className="btn btn-quiet btn-small" aria-expanded={showWarnings} onClick={() => setShowWarnings((s) => !s)}>
              {plural(result.warnings.length, 'thing', 'things')} didn't carry over exactly
            </button>
            {showWarnings && (
              <ul>
                {result.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            )}
          </div>
        )}
        {file && <StartOver onClick={clear} />}
      </div>
    </>
  );

  return (
    <ToolPage tool={tool}>
      <Workspace main={main} settings={settings} />
    </ToolPage>
  );
}
