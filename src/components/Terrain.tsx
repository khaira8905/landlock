import { useEffect, useRef, useState } from 'react';
import { screenToMap } from '../lib/terrain/camera';
import { TerrainField } from '../lib/terrain/field';
import { heightAt, toMetres, type Bump } from '../lib/terrain/noise';
import { DAY, NIGHT } from '../lib/terrain/palette';
import { ReliefRenderer, type Ripple } from '../lib/terrain/relief';
import { onDrop } from '../state/handoff';

export interface Readout {
  /** Map position, in metres east and north of the map's centre. */
  east: number;
  north: number;
  elevation: number;
}

interface Props {
  /** Drift, follow the cursor, and react to dropped files. */
  live?: boolean;
  seed?: number;
  /** 0 = straight down, 1 = full perspective. */
  tilt?: number;
  /** Flatten to top-down as the canvas scrolls out of view. */
  flattenOnScroll?: boolean;
  /** 0..1, how strongly the terrain shows over the paper. */
  strength?: number;
  className?: string;
  onReadout?: (r: Readout | null) => void;
}

type Vec3 = [number, number, number];

const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const easeOut = (x: number) => 1 - Math.pow(1 - x, 3);

function toSpherical([x, y, z]: Vec3): [number, number] {
  return [Math.atan2(y, x), Math.atan2(z, Math.hypot(x, y))];
}

/** The light path between themes: the sun swings round and dips low, like a sunset. */
function lightAt(from: Vec3, to: Vec3, k: number): Vec3 {
  const [a0, e0] = toSpherical(from);
  const [a1, e1] = toSpherical(to);
  let da = a1 - a0;
  if (da > Math.PI) da -= 2 * Math.PI;
  if (da < -Math.PI) da += 2 * Math.PI;
  const az = a0 + da * k;
  const el = Math.max(0.06, e0 + (e1 - e0) * k - 0.32 * Math.sin(Math.PI * k));
  return [Math.cos(az) * Math.cos(el), Math.sin(az) * Math.cos(el), Math.sin(el)];
}

const isNight = () => document.documentElement.dataset.theme === 'night';
export const METRES_PER_PX = 4;

/**
 * Shaded relief map behind the hero and tool headers. WebGL2 when available;
 * otherwise contour lines on a 2D canvas. With prefers-reduced-motion it draws
 * still frames and switches themes without the light sweep.
 */
export function Terrain({ live = false, seed = 7, tilt = 0, flattenOnScroll = false, strength = 1, className = '', onReadout }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const [mode, setMode] = useState<'gl' | '2d'>('gl');
  const readoutRef = useRef(onReadout);
  readoutRef.current = onReadout;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const animate = live && !reduce;

    let renderer = mode === 'gl' ? ReliefRenderer.create(canvas, DAY, NIGHT) : null;
    if (mode === 'gl' && !renderer) {
      setMode('2d'); // remounts the canvas as a 2D one
      return;
    }
    const ctx2d = mode === '2d' ? canvas.getContext('2d') : null;
    const field = mode === '2d' ? new TerrainField(seed) : null;

    let width = 0;
    let height = 0;
    let time = (seed % 1000) / 61;
    let night = isNight() ? 1 : 0;
    let light: Vec3 = night ? NIGHT.light : DAY.light;
    let themeAnim: { from: Vec3; to: Vec3; n0: number; n1: number; start: number } | null = null;
    let currentTilt = tilt;
    let raf = 0;
    let last = 0;
    let activeUntil = 0;
    let visible = true;

    const pointer: Bump = { x: 0, y: 0, radius: 150, height: 0 };
    const target = { sx: 0, sy: 0, active: false };
    const hills: { x: number; y: number; born: number }[] = [];
    const ripples: { x: number; y: number; born: number }[] = [];

    const tiltNow = () => {
      if (!flattenOnScroll) return tilt;
      const rect = canvas.getBoundingClientRect();
      const scrolled = Math.min(1, Math.max(0, -rect.top / Math.max(1, rect.height * 0.8)));
      return tilt * (1 - easeOut(scrolled));
    };

    const bumpsAt = (now: number): Bump[] => {
      const list: Bump[] = [];
      if (pointer.height > 0.002) list.push(pointer);
      for (let i = hills.length - 1; i >= 0; i--) {
        const age = now - hills[i].born;
        if (age > 12000) {
          hills.splice(i, 1);
          continue;
        }
        const rise = easeOut(Math.min(1, age / 900));
        const fall = Math.exp(-Math.max(0, age - 2500) / 3500);
        list.push({ x: hills[i].x, y: hills[i].y, radius: 170, height: 1.1 * rise * fall });
      }
      return list.slice(0, 8);
    };

    const ripplesAt = (now: number): Ripple[] => {
      for (let i = ripples.length - 1; i >= 0; i--) if (now - ripples[i].born > 2400) ripples.splice(i, 1);
      return ripples.map((r) => ({ x: r.x, y: r.y, age: (now - r.born) / 1000 }));
    };

    const stepTheme = (now: number) => {
      if (!themeAnim) return;
      const k = Math.min(1, (now - themeAnim.start) / 900);
      const e = easeInOut(k);
      light = lightAt(themeAnim.from, themeAnim.to, e);
      night = themeAnim.n0 + (themeAnim.n1 - themeAnim.n0) * e;
      if (k >= 1) themeAnim = null;
    };

    const draw = (now = performance.now()) => {
      if (renderer) {
        renderer.render({ time, seed, tilt: currentTilt, night, light, strength, bumps: bumpsAt(now), ripples: ripplesAt(now) });
      } else if (ctx2d && field) {
        const s = getComputedStyle(document.documentElement);
        const colors = { line: s.getPropertyValue('--contour').trim(), index: s.getPropertyValue('--contour-index').trim() };
        const screenBumps = bumpsAt(now).map((b) => ({ ...b, x: b.x + width / 2, y: b.y + height / 2 }));
        field.draw(ctx2d, time, screenBumps, colors, Math.min(2, window.devicePixelRatio || 1));
      }
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      width = rect.width;
      height = rect.height;
      if (renderer) renderer.resize(width, height, window.devicePixelRatio || 1);
      else if (field) {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        field.resize(width, height);
      }
      draw();
    };

    const toMap = (sx: number, sy: number) => {
      if (!renderer) return { x: sx - width / 2, y: sy - height / 2, depth: 1 };
      return screenToMap(sx, sy, width, height, currentTilt);
    };

    let lastReadout = 0;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (!visible || document.hidden) {
        last = now;
        return;
      }
      const busy = now < activeUntil || themeAnim || ripples.length || hills.length;
      if (now - last < (busy ? 15 : 32)) return; // 60 fps while something moves, 30 while drifting
      const dt = Math.min(64, now - last);
      last = now;
      time += dt * 0.000035;
      currentTilt += (tiltNow() - currentTilt) * 0.2;
      if (target.active) {
        const m = toMap(target.sx, target.sy);
        if (pointer.height < 0.01) {
          pointer.x = m.x;
          pointer.y = m.y;
        }
        pointer.x += (m.x - pointer.x) * 0.16;
        pointer.y += (m.y - pointer.y) * 0.16;
        pointer.height += (0.34 - pointer.height) * 0.08;
      } else {
        pointer.height *= 0.92;
      }
      stepTheme(now);
      draw(now);
      if (readoutRef.current && target.active && now - lastReadout > 60) {
        lastReadout = now;
        const m = toMap(target.sx, target.sy);
        readoutRef.current({
          east: Math.round(m.x * METRES_PER_PX),
          north: Math.round(-m.y * METRES_PER_PX),
          elevation: toMetres(heightAt(m.x, m.y, time, seed, bumpsAt(now))),
        });
      }
    };

    // Theme changes: sweep the light (or jump, without animation).
    const onTheme = () => {
      const toNight = isNight();
      const to: Vec3 = toNight ? NIGHT.light : DAY.light;
      if (reduce) {
        light = to;
        night = toNight ? 1 : 0;
        draw();
        return;
      }
      themeAnim = { from: light, to, n0: night, n1: toNight ? 1 : 0, start: performance.now() };
      if (!animate) {
        // Still maps play the sweep once, then stop.
        const run = (now: number) => {
          stepTheme(now);
          draw(now);
          if (themeAnim) raf = requestAnimationFrame(run);
        };
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(run);
      }
    };

    const onPointer = (e: PointerEvent | DragEvent) => {
      if ('pointerType' in e && e.pointerType !== 'mouse') return;
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      target.active = sx >= 0 && sy >= 0 && sx <= rect.width && sy <= rect.height;
      target.sx = sx;
      target.sy = sy;
      if (target.active) activeUntil = performance.now() + 1200;
      else readoutRef.current?.(null);
    };
    const onLeave = () => {
      target.active = false;
      readoutRef.current?.(null);
    };
    const onScroll = () => {
      activeUntil = performance.now() + 400;
    };

    const onLost = (e: Event) => {
      e.preventDefault();
      cancelAnimationFrame(raf);
    };
    const onRestored = () => {
      renderer = ReliefRenderer.create(canvas, DAY, NIGHT);
      resize();
      if (animate) raf = requestAnimationFrame(frame);
    };

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(canvas);
    currentTilt = tiltNow();
    resize();
    setReady(true);
    window.addEventListener('landlock:theme', onTheme);
    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', onRestored);

    let intersection: IntersectionObserver | null = null;
    let offDrop = () => {};
    if (animate) {
      intersection = new IntersectionObserver((entries) => {
        visible = entries[0]?.isIntersecting ?? true;
      });
      intersection.observe(canvas);
      window.addEventListener('pointermove', onPointer, { passive: true });
      window.addEventListener('dragover', onPointer, { passive: true });
      window.addEventListener('scroll', onScroll, { passive: true });
      document.documentElement.addEventListener('pointerleave', onLeave);
      offDrop = onDrop((point) => {
        const rect = canvas.getBoundingClientRect();
        const sx = point.x - rect.left;
        const sy = point.y - rect.top;
        const m = toMap(sx, sy);
        const now = performance.now();
        hills.push({ x: m.x, y: m.y, born: now });
        for (let i = 0; i < 3; i++) ripples.push({ x: sx, y: sy, born: now + i * 180 });
        target.active = false;
      });
      raf = requestAnimationFrame(frame);
    }

    return () => {
      cancelAnimationFrame(raf);
      resizeObserver.disconnect();
      intersection?.disconnect();
      offDrop();
      window.removeEventListener('landlock:theme', onTheme);
      window.removeEventListener('pointermove', onPointer);
      window.removeEventListener('dragover', onPointer);
      window.removeEventListener('scroll', onScroll);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      renderer?.dispose();
    };
  }, [live, seed, tilt, flattenOnScroll, strength, mode]);

  return <canvas key={mode} ref={ref} className={`terrain ${className}`} data-ready={ready} data-mode={mode} aria-hidden="true" />;
}
