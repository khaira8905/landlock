import { useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { Link } from './Link';
import { BrandMark, Chevron, Menu, Moon, Search, Sun } from './Icons';
import { CommandPalette, isMac } from './CommandPalette';
import { Dialog } from './Dialog';
import { GROUPS, TOOLS, type GroupId } from '../tools/registry';
import { setTheme, useTheme, type Theme } from '../state/theme';
import { usePath } from '../state/router';

export function Header() {
  const [scrolled, setScrolled] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const path = usePath();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => setMenuOpen(false), [path]);

  // Ctrl/Cmd+K anywhere, or "/" when not typing, opens the finder.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = !!target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
      if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setMenuOpen(false);
        setPaletteOpen((o) => !o);
      } else if (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setPaletteOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <header className="site-header" data-scrolled={scrolled}>
      <div className="page">
        <Link href="/" className="brand" aria-label="Landlock, home">
          <BrandMark />
          <span>Landlock</span>
        </Link>
        <Nav />
        <div className="header-tools">
          <button type="button" className="search-btn" onClick={() => setPaletteOpen(true)} aria-label="Find a tool" aria-keyshortcuts="Control+K Meta+K">
            <Search />
            <span className="search-text">Find a tool</span>
            <kbd>{isMac() ? '⌘K' : 'Ctrl K'}</kbd>
          </button>
          <OfflineStatus />
          <ThemeSwitch />
          <button type="button" className="icon-btn menu-btn" aria-label="Menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}>
            <Menu />
          </button>
        </div>
      </div>
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <MobileMenu
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        onSearch={() => {
          setMenuOpen(false);
          setPaletteOpen(true);
        }}
      />
    </header>
  );
}

function MobileMenu({ open, onClose, onSearch }: { open: boolean; onClose: () => void; onSearch: () => void }) {
  const path = usePath();
  return (
    <Dialog open={open} onClose={onClose} title="Menu" variant="sheet" className="mobile-menu">
      <button type="button" className="search-btn wide" onClick={onSearch}>
        <Search />
        <span className="search-text">Find a tool</span>
      </button>
      <nav aria-label="All tools">
        {GROUPS.map((g, gi) => (
          <section key={g.id}>
            <h3>{g.title}</h3>
            <ul>
              {TOOLS.filter((t) => t.group === g.id).map((t, ti) => (
                <motion.li key={t.id} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.05 + (gi * 4 + ti) * 0.025, duration: 0.3, ease: [0.16, 1, 0.3, 1] }}>
                  <Link href={t.path} aria-current={path === t.path ? 'page' : undefined} onClick={onClose}>
                    <span className="tool-icon">
                      <t.icon />
                    </span>
                    <span>
                      <strong>{t.title}</strong>
                      <span>{t.summary}</span>
                    </span>
                  </Link>
                </motion.li>
              ))}
            </ul>
          </section>
        ))}
      </nav>
      <div className="mobile-menu-foot">
        <ThemeSwitch />
      </div>
    </Dialog>
  );
}

function Nav() {
  const [open, setOpen] = useState<GroupId | null>(null);
  const path = usePath();
  const navRef = useRef<HTMLElement>(null);
  const baseId = useId();

  useEffect(() => setOpen(null), [path]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!navRef.current?.contains(e.target as Node)) setOpen(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(null);
        (document.getElementById(`${baseId}-${open}`) as HTMLButtonElement | null)?.focus();
      }
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, baseId]);

  return (
    <nav className="main-nav" aria-label="Tools" ref={navRef}>
      {GROUPS.map((g) => {
        const isOpen = open === g.id;
        const menuId = `${baseId}-${g.id}-menu`;
        return (
          <div className="nav-group" key={g.id}>
            <button id={`${baseId}-${g.id}`} className="nav-trigger" aria-expanded={isOpen} aria-controls={menuId} onClick={() => setOpen(isOpen ? null : g.id)}>
              {g.title}
              <Chevron />
            </button>
            <AnimatePresence>
              {isOpen && (
                <motion.ul
                  id={menuId}
                  className="nav-menu"
                  initial={{ opacity: 0, y: -6, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -4, scale: 0.98 }}
                  transition={{ duration: 0.18, ease: [0.22, 0.8, 0.24, 1] }}
                  style={{ transformOrigin: 'top left' }}
                >
                  {TOOLS.filter((t) => t.group === g.id).map((t) => (
                    <li key={t.id}>
                      <Link href={t.path} aria-current={path === t.path ? 'page' : undefined}>
                        <strong>{t.title}</strong>
                        <span>{t.summary}</span>
                      </Link>
                    </li>
                  ))}
                </motion.ul>
              )}
            </AnimatePresence>
          </div>
        );
      })}
    </nav>
  );
}

function ThemeSwitch() {
  const theme = useTheme();
  const knobId = useId();
  const options: { value: Theme; label: string; icon: typeof Sun }[] = [
    { value: 'day', label: 'Day', icon: Sun },
    { value: 'night', label: 'Night', icon: Moon },
  ];
  return (
    <div className="theme-switch" role="group" aria-label="Colour theme">
      {options.map(({ value, label, icon: IconC }) => {
        const active = theme === value;
        return (
          <button
            key={value}
            type="button"
            aria-pressed={active}
            title={`${label} theme`}
            onClick={() => {
              setTheme(value);
            }}
          >
            {active && <motion.span layoutId={`theme-knob-${knobId}`} className="knob" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
            <IconC />
            <span className="word">{label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Shows whether every tool is saved for offline use, and says so when the network is gone. */
function OfflineStatus() {
  const supported = typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
  const {
    offlineReady: [offlineReady],
  } = useRegisterSW({ immediate: true });
  const [online, setOnline] = useState(() => navigator.onLine);
  const [controlled, setControlled] = useState(() => supported && !!navigator.serviceWorker.controller);

  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    const onController = () => setControlled(true);
    if (supported) navigator.serviceWorker.addEventListener('controllerchange', onController);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
      if (supported) navigator.serviceWorker.removeEventListener('controllerchange', onController);
    };
  }, [supported]);

  if (!supported || import.meta.env.DEV) return null;
  const state = !online ? 'offline' : offlineReady || controlled ? 'ready' : 'preparing';
  const text = {
    offline: "You're offline. Everything still works.",
    ready: 'Works offline',
    preparing: 'Saving for offline use',
  }[state];
  return (
    <span className="offline-status" data-state={state} role="status" title={text}>
      <span className="dot" aria-hidden="true" />
      <span className="text">{text}</span>
    </span>
  );
}
