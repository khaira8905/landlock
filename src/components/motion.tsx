/** Small motion pieces shared across tools. */
import { useEffect, useState, type ReactNode } from 'react';
import { animate, motion, useReducedMotion } from 'motion/react';

/**
 * The primary action. While running, water rises through contour bands inside
 * the button: `progress` 0..1, or undefined for work of unknown length.
 */
export function RunButton({
  running,
  progress,
  disabled,
  onClick,
  children,
  runningLabel,
}: {
  running: boolean;
  progress?: number;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
  runningLabel?: ReactNode;
}) {
  const level = running ? (progress === undefined ? undefined : Math.max(0.06, Math.min(1, progress))) : 0;
  return (
    <button
      type="button"
      className="btn btn-primary btn-wide run-btn"
      data-running={running}
      data-indeterminate={running && progress === undefined}
      disabled={disabled || running}
      aria-busy={running}
      onClick={onClick}
    >
      <span className="water" aria-hidden="true" style={level === undefined ? undefined : { transform: `translateY(${(1 - level) * 100}%)` }}>
        <svg className="wave" viewBox="0 0 120 8" preserveAspectRatio="none">
          <path d="M0 4 Q 15 0 30 4 T 60 4 T 90 4 T 120 4 V 8 H 0 Z" />
        </svg>
      </span>
      <span className="run-label">{running ? (runningLabel ?? children) : children}</span>
    </button>
  );
}

/** Animates a number from `from` to `to` and renders it with `format`. */
export function CountUp({ from, to, format, duration = 0.9 }: { from: number; to: number; format: (n: number) => string; duration?: number }) {
  const reduce = useReducedMotion();
  const [value, setValue] = useState(reduce ? to : from);
  useEffect(() => {
    if (reduce) {
      setValue(to);
      return;
    }
    const controls = animate(from, to, { duration, ease: [0.16, 1, 0.3, 1], onUpdate: setValue });
    return () => controls.stop();
  }, [from, to, duration, reduce]);
  return <span className="num">{format(value)}</span>;
}

/** Contour rings that ripple out once from whatever they wrap, e.g. a fresh download button. */
export function Ripple({ children, trigger }: { children: ReactNode; trigger: unknown }) {
  // A new key restarts the CSS animation each time `trigger` changes.
  const [key, setKey] = useState(0);
  useEffect(() => setKey((k) => k + 1), [trigger]);
  return (
    <span className="ripple-host">
      {children}
      <span className="ripple-rings" key={key} aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
    </span>
  );
}

/** Fades and lifts content into place the first time it scrolls into view. */
export function Reveal({ children, delay = 0, className, as = 'div' }: { children: ReactNode; delay?: number; className?: string; as?: 'div' | 'section' | 'li' }) {
  const Comp = motion[as];
  return (
    <Comp
      className={className}
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '0px 0px -10% 0px' }}
      transition={{ duration: 0.7, delay, ease: [0.16, 1, 0.3, 1] }}
    >
      {children}
    </Comp>
  );
}
