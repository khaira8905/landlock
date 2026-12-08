/**
 * A tiny history-based router. Page changes run inside a View Transition where
 * the browser supports it, so a tool card can morph into the tool page header.
 */
import { useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';

const listeners = new Set<() => void>();
let preload: ((path: string) => Promise<unknown>) | null = null;

function subscribe(callback: () => void) {
  listeners.add(callback);
  window.addEventListener('popstate', callback);
  return () => {
    listeners.delete(callback);
    window.removeEventListener('popstate', callback);
  };
}

export function usePath(): string {
  return useSyncExternalStore(subscribe, () => window.location.pathname);
}

/** Lets the app load a page's code before the transition starts, so it never morphs into a spinner. */
export function setRoutePreloader(fn: (path: string) => Promise<unknown>): void {
  preload = fn;
}

type ViewTransitionDoc = Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void> } };

function update(url: URL) {
  window.history.pushState(null, '', url.pathname + url.hash);
  listeners.forEach((l) => l());
}

function scroll(url: URL) {
  if (url.hash) {
    requestAnimationFrame(() => document.getElementById(url.hash.slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  } else {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }
}

export async function navigate(to: string): Promise<void> {
  const url = new URL(to, window.location.href);
  if (url.pathname === window.location.pathname) {
    if (url.hash !== window.location.hash) {
      window.history.pushState(null, '', url.pathname + url.hash);
      scroll(url);
    }
    return;
  }
  await preload?.(url.pathname).catch(() => {});
  const doc = document as ViewTransitionDoc;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce || typeof doc.startViewTransition !== 'function') {
    update(url);
    scroll(url);
    return;
  }
  doc.startViewTransition(() => {
    flushSync(() => update(url));
    scroll(url);
  });
}
