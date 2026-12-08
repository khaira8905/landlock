/** Day / night theme, stored in localStorage. */
import { useSyncExternalStore } from 'react';

export type Theme = 'day' | 'night';

const STORAGE_KEY = 'landlock-theme';
const THEME_COLOR: Record<Theme, string> = { day: '#F5F7F6', night: '#070D14' };
const listeners = new Set<() => void>();

function read(): Theme {
  return document.documentElement.dataset.theme === 'night' ? 'night' : 'day';
}

function subscribe(callback: () => void) {
  listeners.add(callback);
  return () => listeners.delete(callback);
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, read);
}

function apply(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOR[theme]);
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    /* private mode: the choice just won't persist */
  }
  listeners.forEach((l) => l());
  window.dispatchEvent(new Event('landlock:theme'));
}

/**
 * Switches theme. The terrain sweeps its light across (see Terrain.tsx) while
 * page colours crossfade over the same 900 ms.
 */
export function setTheme(theme: Theme): void {
  if (theme === read()) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const root = document.documentElement;
  if (!reduce) {
    root.classList.add('theme-shift');
    window.clearTimeout(shiftTimer);
    shiftTimer = window.setTimeout(() => root.classList.remove('theme-shift'), 950);
  }
  apply(theme);
}

let shiftTimer = 0;
