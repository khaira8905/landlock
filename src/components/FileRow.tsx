import { forwardRef, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { Check } from './Icons';

export type RowStatus = 'ready' | 'working' | 'done' | 'error';

interface Props {
  name: string;
  thumb: ReactNode;
  meta: ReactNode;
  status: RowStatus;
  actions?: ReactNode;
  grip?: ReactNode;
  /** Extra content shown full-width under the row, such as details. */
  extra?: ReactNode;
  /** Position in its list; rows added together arrive one after another. */
  index?: number;
}

/** One file in a list: preview, name, details, and what you can do with it. */
export const FileRow = forwardRef<HTMLLIElement, Props>(function FileRow({ name, thumb, meta, status, actions, grip, extra, index = 0 }, ref) {
  return (
    <motion.li
      ref={ref}
      layout="position"
      className={`file-row ${grip ? '' : 'no-grip'}`}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: -12, transition: { duration: 0.15 } }}
      transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1], delay: Math.min(index, 10) * 0.04 }}
    >
      {grip}
      <div className="thumb">{thumb}</div>
      <div style={{ minWidth: 0 }}>
        <div className="file-name" title={name}>
          {name}
        </div>
        <div className="file-meta">{meta}</div>
      </div>
      <div className="file-actions">
        {status === 'working' && <span className="spinner" role="img" aria-label="Working" />}
        {status === 'done' && !actions && (
          <span className="status-badge done">
            <Check /> Done
          </span>
        )}
        {actions}
      </div>
      {extra && <div className="file-extra">{extra}</div>}
      {status === 'working' && <motion.span className="progress" initial={{ scaleX: 0 }} animate={{ scaleX: 0.9 }} transition={{ duration: 2.5, ease: 'easeOut' }} />}
    </motion.li>
  );
});

/** Thumbnail from an object URL, with an icon fallback for formats the browser can't preview. */
export function Thumb({ url, fallback, onSize }: { url?: string | null; fallback: ReactNode; onSize?: (w: number, h: number) => void }) {
  if (!url) return <>{fallback}</>;
  return <img src={url} alt="" loading="lazy" decoding="async" onLoad={(e) => onSize?.(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)} />;
}
