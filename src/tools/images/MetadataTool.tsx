/** Shows what a photo says about itself, then removes it. */
import { useEffect, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { DropZone } from '../../components/DropZone';
import { FileRow, Thumb } from '../../components/FileRow';
import { Notice } from '../../components/controls';
import { Check, Close, Download, ImageIcon } from '../../components/Icons';
import { RunButton } from '../../components/motion';
import { ToolPage, Workspace } from '../../components/ToolPage';
import { readMetadata, stripMetadataLossless, type MetadataReport } from '../../lib/image/metadata';
import { processImage } from '../../lib/image/client';
import { baseName, downloadBlob, extensionOf, formatBytes, KIND_LABEL, type FileKind } from '../../lib/files';
import { acceptAttr, type ToolDef } from '../registry';
import { DownloadResults, StartOver, errorText, plural, useItems, type Item } from '../shared';

const MIME: Partial<Record<FileKind, string>> = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

interface Reports {
  before?: MetadataReport;
  after?: MetadataReport;
}

export default function MetadataTool({ tool }: { tool: ToolDef }) {
  const { items, add, update, remove, clear, rejected } = useItems(tool);
  const [reports, setReports] = useState<Record<string, Reports>>({});
  const [open, setOpen] = useState<string | null>(null);
  const [running, setRunning] = useState(false);

  // Read metadata for newly added files.
  useEffect(() => {
    for (const item of items) {
      if (reports[item.id]) continue;
      setReports((r) => ({ ...r, [item.id]: {} }));
      readMetadata(item.file).then((before) => setReports((r) => ({ ...r, [item.id]: { ...r[item.id], before } })));
    }
  }, [items, reports]);

  async function clean() {
    setRunning(true);
    for (const item of items) {
      update(item.id, { status: 'working', error: undefined });
      try {
        const bytes = new Uint8Array(await item.file.arrayBuffer());
        const stripped = stripMetadataLossless(bytes);
        let blob: Blob;
        let name: string;
        let note = '';
        if (stripped) {
          blob = new Blob([stripped.bytes as Uint8Array<ArrayBuffer>], {
            type: MIME[item.kind] ?? item.file.type,
          });
          name = `${baseName(item.file.name)}-clean.${extensionOf(item.file.name) || 'jpg'}`;
          note = 'Image quality unchanged';
        } else {
          const toJpeg = item.kind === 'heic' || item.kind === 'avif' || item.kind === 'bmp' || item.kind === 'tiff';
          const r = await processImage(item.file, {
            output: toJpeg ? 'image/jpeg' : 'image/png',
            quality: 0.92,
            resize: { mode: 'none' },
            background: '#ffffff',
          });
          blob = r.blob;
          name = `${baseName(item.file.name)}-clean.${toJpeg ? 'jpg' : 'png'}`;
          note = `Saved as ${toJpeg ? 'JPG' : 'PNG'}, since ${KIND_LABEL[item.kind]} files can't be cleaned in place`;
        }
        const after = await readMetadata(blob);
        setReports((r) => ({ ...r, [item.id]: { ...r[item.id], after } }));
        update(item.id, {
          status: 'done',
          result: { blob, name, note, url: URL.createObjectURL(blob) },
        });
      } catch (err) {
        update(item.id, { status: 'error', error: errorText(err) });
      }
    }
    setRunning(false);
  }

  const done = items.filter((i) => i.status === 'done' && i.result);
  const withLocation = items.filter((i) => reports[i.id]?.before?.hasLocation).length;

  const main = (
    <>
      <DropZone
        size={items.length ? 'compact' : 'large'}
        accept={acceptAttr(tool)}
        onFiles={add}
        pasteImages
        title={items.length ? 'Add more photos' : 'Drop photos here'}
        hint="You'll see what each photo contains before anything is changed."
        buttonLabel={items.length ? 'Add photos' : 'Choose photos'}
      />
      {rejected.map((r) => (
        <Notice key={r} tone="error">
          {r}
        </Notice>
      ))}
      {items.length > 0 && (
        <ul className="file-list">
          <AnimatePresence initial={false}>
            {items.map((item, index) => {
              const rep = reports[item.id] ?? {};
              const expanded = open === item.id;
              return (
                <FileRow
                  key={item.id}
                  index={index}
                  name={item.result?.name ?? item.file.name}
                  status={item.status}
                  thumb={<Thumb url={item.result?.url ?? item.url} fallback={<ImageIcon />} />}
                  meta={<MetaSummary item={item} rep={rep} />}
                  actions={
                    <>
                      {rep.before && rep.before.groups.length > 0 && item.status !== 'done' && (
                        <button type="button" className="btn btn-quiet btn-small" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : item.id)}>
                          {expanded ? 'Hide details' : 'Details'}
                        </button>
                      )}
                      {item.status === 'done' && item.result && (
                        <button type="button" className="btn btn-secondary btn-small" onClick={() => downloadBlob(item.result!.blob, item.result!.name)}>
                          <Download /> Download
                        </button>
                      )}
                      {item.status !== 'working' && (
                        <button type="button" className="icon-btn" aria-label={`Remove ${item.file.name}`} onClick={() => remove(item.id)} disabled={running}>
                          <Close />
                        </button>
                      )}
                    </>
                  }
                  extra={expanded && rep.before && item.status !== 'done' ? <MetaDetails report={rep.before} /> : undefined}
                />
              );
            })}
          </AnimatePresence>
        </ul>
      )}
    </>
  );

  const settings = (
    <>
      <h2>What gets removed</h2>
      <p className="settings-note">
        Location, camera and lens details, the date and time taken, author and software notes, and hidden extra images. The picture itself is not touched, and its rotation is kept.
      </p>
      {withLocation > 0 && (
        <Notice tone="error">
          {plural(withLocation, 'photo')} {withLocation === 1 ? 'shows' : 'show'} where {withLocation === 1 ? 'it was' : 'they were'} taken.
        </Notice>
      )}
      <div className="settings-actions">
        <RunButton running={running} disabled={!items.length} onClick={clean} runningLabel="Removing…">
          {items.length ? `Remove metadata from ${plural(items.length, 'photo')}` : 'Remove metadata'}
        </RunButton>
        {done.length > 0 && !running && <DownloadResults results={done.map((i) => i.result!)} zipName="clean-photos.zip" />}
        {done.length > 0 && <p className="settings-note">Each cleaned file was read again to check that nothing is left.</p>}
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

function MetaSummary({ item, rep }: { item: Item; rep: Reports }) {
  if (item.status === 'error') return <span className="error">{item.error}</span>;
  if (item.status === 'done' && item.result) {
    const left = rep.after?.total ?? 0;
    return (
      <>
        {left === 0 ? (
          <span className="clean">
            <Check
              style={{
                display: 'inline',
                width: 15,
                height: 15,
                verticalAlign: '-2px',
              }}
            />{' '}
            No metadata left
          </span>
        ) : (
          <span className="found">{plural(left, 'detail')} still found</span>
        )}
        <span>{formatBytes(item.result.blob.size)}</span>
        {item.result.note && <span className="note">{item.result.note}</span>}
      </>
    );
  }
  if (!rep.before) return <span>Reading…</span>;
  const { total, hasLocation } = rep.before;
  return (
    <>
      <span>{KIND_LABEL[item.kind]}</span>
      <span>{formatBytes(item.file.size)}</span>
      {total === 0 ? (
        <span>No metadata found</span>
      ) : (
        <span className={hasLocation ? 'found' : ''}>
          {plural(total, 'detail')} found
          {hasLocation ? ', including location' : ''}
        </span>
      )}
    </>
  );
}

function MetaDetails({ report }: { report: MetadataReport }) {
  return (
    <div className="meta-groups">
      {report.groups.map((g) => (
        <section key={g.title}>
          <h4 data-sensitive={g.title === 'Location'}>{g.title}</h4>
          <dl>
            {g.fields.map((f) => (
              <div key={f.label} style={{ display: 'contents' }}>
                <dt>{f.label}</dt>
                <dd>{f.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}
