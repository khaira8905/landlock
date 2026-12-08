import { useEffect, useId, useMemo, useRef, useState, type ComponentType } from 'react';
import { motion } from 'motion/react';
import { Dialog } from './Dialog';
import { Moon, Search, Sun } from './Icons';
import { GROUPS, TOOLS } from '../tools/registry';
import { navigate } from '../state/router';
import { setTheme, useTheme } from '../state/theme';

interface Entry {
  id: string;
  title: string;
  detail: string;
  group: string;
  icon: ComponentType;
  keywords: string;
  run: () => void;
}

/** Lower score is better; null means no match. */
export function scoreEntry(query: string, title: string, haystack: string): number | null {
  const q = query.trim().toLowerCase();
  if (!q) return 0;
  const t = title.toLowerCase();
  if (t.startsWith(q)) return 0;
  if (t.split(/\s+/).some((w) => w.startsWith(q))) return 1;
  if (t.includes(q)) return 2;
  const words = q.split(/\s+/);
  const hay = `${t} ${haystack.toLowerCase()}`;
  if (words.every((w) => hay.includes(w))) return 3;
  return null;
}

export const isMac = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/** Ctrl/Cmd+K finder for every tool, plus the theme switch. */
export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const theme = useTheme();
  const listId = useId();
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActive(0);
    }
  }, [open]);

  const entries: Entry[] = useMemo(
    () => [
      ...TOOLS.map((t) => ({
        id: t.id,
        title: t.title,
        detail: t.summary,
        group: GROUPS.find((g) => g.id === t.group)!.title,
        icon: t.icon,
        keywords: `${t.summary} ${t.formats} ${t.keywords ?? ''}`,
        run: () => void navigate(t.path),
      })),
      {
        id: 'theme',
        title: theme === 'day' ? 'Switch to night' : 'Switch to day',
        detail: 'Change the colour theme',
        group: 'Settings',
        icon: theme === 'day' ? Moon : Sun,
        keywords: 'theme dark light mode night day colour color',
        run: () => setTheme(theme === 'day' ? 'night' : 'day'),
      },
    ],
    [theme],
  );

  const results = useMemo(() => {
    return entries
      .map((e) => ({ e, s: scoreEntry(query, e.title, `${e.detail} ${e.group} ${e.keywords}`) }))
      .filter((r): r is { e: Entry; s: number } => r.s !== null)
      .sort((a, b) => a.s - b.s)
      .map((r) => r.e);
  }, [entries, query]);

  useEffect(() => setActive(0), [query]);
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const choose = (e: Entry | undefined) => {
    if (!e) return;
    onClose();
    // Let the dialog start closing before the page changes.
    requestAnimationFrame(() => e.run());
  };

  return (
    <Dialog open={open} onClose={onClose} title="Find a tool" hideTitle variant="top" className="palette">
      <div className="palette-search">
        <Search />
        <input
          data-autofocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search tools, like “compress” or “HEIC”"
          aria-label="Search tools"
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={results[active] ? `${listId}-${results[active].id}` : undefined}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActive((a) => Math.min(results.length - 1, a + 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((a) => Math.max(0, a - 1));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              choose(results[active]);
            }
          }}
        />
        <kbd>Esc</kbd>
      </div>
      <ul className="palette-list" role="listbox" id={listId} ref={listRef} aria-label="Tools">
        {results.map((e, i) => (
          <li key={e.id} id={`${listId}-${e.id}`} role="option" aria-selected={i === active} data-index={i} onPointerMove={() => setActive(i)} onClick={() => choose(e)}>
            {i === active && <motion.span layoutId="palette-active" className="palette-active" transition={{ type: 'spring', stiffness: 520, damping: 40 }} />}
            <span className="palette-icon">
              <e.icon />
            </span>
            <span className="palette-text">
              <strong>{e.title}</strong>
              <span>{e.detail}</span>
            </span>
            <span className="palette-group">{e.group}</span>
          </li>
        ))}
        {!results.length && <li className="palette-empty">No tool matches “{query}”.</li>}
      </ul>
    </Dialog>
  );
}
