import { useEffect, useMemo, useState } from 'react';
import { DropZone } from '../../components/DropZone';
import { FileRow } from '../../components/FileRow';
import { Field, Notice, Segmented } from '../../components/controls';
import { Close, FilePdf } from '../../components/Icons';
import { RunButton } from '../../components/motion';
import { ToolPage, Workspace } from '../../components/ToolPage';
import { extractPages, loadPdf } from '../../lib/pdf/build';
import { describeRange, formatPages, parsePageRanges, rangesToPages, type PageRange } from '../../lib/pdf/pageRanges';
import { baseName, formatBytes } from '../../lib/files';
import { acceptAttr, type ToolDef } from '../registry';
import { DownloadResults, StartOver, errorText, plural, useItems } from '../shared';
import { PageGrid, usePdfDoc, useThumbnails } from './common';

type Mode = 'pick' | 'ranges' | 'every';

export default function SplitTool({ tool }: { tool: ToolDef }) {
  const { items, add, clear, rejected } = useItems(tool);
  const file = items[0]?.file ?? null;
  const { doc, error: openError } = usePdfDoc(file);
  const thumbs = useThumbnails(doc);
  const count = doc?.numPages ?? 0;

  const [mode, setMode] = useState<Mode>('pick');
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [pickText, setPickText] = useState('');
  const [rangeText, setRangeText] = useState('');
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState<{ blob: Blob; name: string }[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSelected(new Set());
    setPickText('');
    setResults([]);
    setError(null);
    if (count) setRangeText(count > 1 ? `1-${Math.ceil(count / 2)}, ${Math.ceil(count / 2) + 1}-${count}` : '1');
  }, [doc, count]);

  const rangeParse = useMemo(() => (count ? parsePageRanges(rangeText, count) : null), [rangeText, count]);
  const pickParse = useMemo(() => (count && pickText.trim() ? parsePageRanges(pickText, count) : null), [pickText, count]);

  const toggle = (p: number) => {
    const next = new Set(selected);
    if (next.has(p)) next.delete(p);
    else next.add(p);
    setSelected(next);
    setPickText(formatPages([...next]));
    setResults([]);
  };

  const highlighted = useMemo(() => {
    if (mode === 'pick') return selected;
    if (mode === 'every') return new Set(Array.from({ length: count }, (_, i) => i + 1));
    return rangeParse?.ok ? new Set(rangesToPages(rangeParse.ranges)) : new Set<number>();
  }, [mode, selected, count, rangeParse]);

  const plan: { pages: number[]; label: string }[] = useMemo(() => {
    if (mode === 'pick')
      return selected.size
        ? [
            {
              pages: [...selected].sort((a, b) => a - b),
              label: `pages-${formatPages([...selected]).replace(/, /g, '_')}`,
            },
          ]
        : [];
    if (mode === 'every')
      return Array.from({ length: count }, (_, i) => ({
        pages: [i + 1],
        label: `page-${i + 1}`,
      }));
    if (!rangeParse?.ok) return [];
    return rangeParse.ranges.map((r: PageRange) => ({
      pages: rangesToPages([r]),
      label: r.start === r.end ? `page-${r.start}` : `pages-${r.start}-${r.end}`,
    }));
  }, [mode, selected, count, rangeParse]);

  async function run() {
    if (!file) return;
    setRunning(true);
    setError(null);
    setResults([]);
    try {
      const source = await loadPdf(file);
      const out: { blob: Blob; name: string }[] = [];
      for (const part of plan)
        out.push({
          blob: await extractPages(source, part.pages),
          name: `${baseName(file.name)}-${part.label}.pdf`,
        });
      setResults(out);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setRunning(false);
    }
  }

  const main = (
    <>
      {!file ? (
        <DropZone accept={acceptAttr(tool)} multiple={false} onFiles={add} title="Drop a PDF here" hint="You'll see every page and pick what to keep." buttonLabel="Choose a PDF" />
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
      {count > 0 && <PageGrid count={count} thumbs={thumbs} selected={highlighted} onToggle={mode === 'pick' ? toggle : undefined} label="Pages" />}
    </>
  );

  const settings = (
    <>
      <h2>Split</h2>
      <Segmented
        label="What to make"
        value={mode}
        onChange={(m) => {
          setMode(m);
          setResults([]);
        }}
        options={[
          { value: 'pick', label: 'Pick pages' },
          { value: 'ranges', label: 'Ranges' },
          { value: 'every', label: 'Every page' },
        ]}
        help={mode === 'pick' ? 'Click pages to choose them. They go into one new PDF.' : mode === 'ranges' ? 'Each range becomes its own PDF.' : 'Each page becomes its own PDF.'}
      />
      {mode === 'pick' && (
        <Field label="Pages" help={pickParse && !pickParse.ok ? undefined : 'For example 1-3, 5, 8-'}>
          <input
            className="input"
            value={pickText}
            placeholder="1-3, 5"
            aria-invalid={!!pickParse && !pickParse.ok}
            disabled={!count}
            onChange={(e) => {
              setPickText(e.target.value);
              setResults([]);
              const parsed = count ? parsePageRanges(e.target.value, count) : null;
              if (parsed?.ok) setSelected(new Set(rangesToPages(parsed.ranges)));
              else if (!e.target.value.trim()) setSelected(new Set());
            }}
          />
          {pickParse && !pickParse.ok && (
            <p className="field-help" style={{ color: 'var(--road)' }}>
              {pickParse.error}
            </p>
          )}
        </Field>
      )}
      {mode === 'ranges' && (
        <Field label="Ranges" help={rangeParse && !rangeParse.ok ? undefined : 'Separate ranges with commas.'}>
          <input
            className="input"
            value={rangeText}
            disabled={!count}
            aria-invalid={!!rangeParse && !rangeParse.ok}
            onChange={(e) => {
              setRangeText(e.target.value);
              setResults([]);
            }}
          />
          {rangeParse && !rangeParse.ok && (
            <p className="field-help" style={{ color: 'var(--road)' }}>
              {rangeParse.error}
            </p>
          )}
          {rangeParse?.ok && <p className="field-help">{rangeParse.ranges.map(describeRange).join('; ')}</p>}
        </Field>
      )}
      <div className="settings-actions">
        <RunButton running={running} disabled={!plan.length} onClick={run} runningLabel="Splitting…">
          {plan.length > 1 ? `Make ${plural(plan.length, 'PDF')}` : plan.length === 1 ? `Make PDF with ${plural(plan[0].pages.length, 'page')}` : 'Choose pages first'}
        </RunButton>
        {error && <Notice tone="error">{error}</Notice>}
        {results.length > 0 && (
          <>
            <Notice tone="success">{results.length === 1 ? `${results[0].name} is ready.` : `${plural(results.length, 'PDF')} ready.`}</Notice>
            <DownloadResults results={results} zipName={`${baseName(file?.name ?? 'split')}-split.zip`} label="Download PDF" />
          </>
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
