import { useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { Sheets } from './Icons';
import { announceDrop } from '../state/handoff';

interface Props {
  onFiles: (files: File[]) => void;
  accept?: string;
  multiple?: boolean;
  size?: 'large' | 'compact';
  title: string;
  hint?: ReactNode;
  buttonLabel?: string;
  /** Also take images pasted with Ctrl/Cmd+V. */
  pasteImages?: boolean;
  children?: ReactNode;
}

function hasFiles(e: DragEvent) {
  return Array.from(e.dataTransfer?.types ?? []).includes('Files');
}

export function DropZone({ onFiles, accept, multiple = true, size = 'large', title, hint, buttonLabel = 'Choose files', pasteImages = false, children }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const depth = useRef(0);
  const [dragging, setDragging] = useState(false);
  const onFilesRef = useRef(onFiles);
  onFilesRef.current = onFiles;

  useEffect(() => {
    if (!pasteImages) return;
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith('image/'));
      if (files.length) {
        e.preventDefault();
        onFilesRef.current(multiple ? files : files.slice(0, 1));
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [pasteImages, multiple]);

  return (
    <div
      className="dropzone"
      data-size={size}
      data-dragging={dragging}
      onDragEnter={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        depth.current++;
        setDragging(true);
      }}
      onDragOver={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      }}
      onDragLeave={() => {
        depth.current = Math.max(0, depth.current - 1);
        if (depth.current === 0) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        depth.current = 0;
        setDragging(false);
        const files = Array.from(e.dataTransfer.files);
        if (!files.length) return;
        announceDrop({ x: e.clientX, y: e.clientY });
        onFiles(multiple ? files : files.slice(0, 1));
      }}
    >
      <div className="dropzone-body">
        <Sheets className="dropzone-icon" />
        <div>
          <p className="dropzone-title">{dragging ? 'Drop to add' : title}</p>
          {hint && size === 'large' && <p className="dropzone-hint">{hint}</p>}
        </div>
        <button type="button" className={size === 'large' ? 'btn btn-primary' : 'btn btn-secondary btn-small'} onClick={() => inputRef.current?.click()}>
          {buttonLabel}
        </button>
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          multiple={multiple}
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = '';
            if (files.length) onFiles(files);
          }}
        />
      </div>
      {children}
    </div>
  );
}
