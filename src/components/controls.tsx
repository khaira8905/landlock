/** Form controls used in tool settings. */
import { useId, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { Alert, Check, Info } from './Icons';

export function Field({ label, value, help, children }: { label: string; value?: ReactNode; help?: ReactNode; children: ReactNode }) {
  return (
    <div className="field">
      <div className="field-label">
        <span>{label}</span>
        {value !== undefined && <span className="value">{value}</span>}
      </div>
      {children}
      {help && <p className="field-help">{help}</p>}
    </div>
  );
}

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  help,
  hideLabel,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  help?: ReactNode;
  hideLabel?: boolean;
}) {
  const id = useId();
  const pick = (index: number) => onChange(options[(index + options.length) % options.length].value);
  const current = options.findIndex((o) => o.value === value);
  return (
    <div className="field">
      <div className={hideLabel ? 'visually-hidden' : 'field-label'} id={`${id}-label`}>
        <span>{label}</span>
      </div>
      <div
        className="segmented"
        role="radiogroup"
        aria-labelledby={`${id}-label`}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
            e.preventDefault();
            pick(current + 1);
          } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
            e.preventDefault();
            pick(current - 1);
          }
        }}
      >
        {options.map((o) => {
          const active = o.value === value;
          return (
            <button key={o.value} type="button" role="radio" aria-checked={active} tabIndex={active ? 0 : -1} onClick={() => onChange(o.value)}>
              {active && <motion.span layoutId={`${id}-fill`} className="seg-fill" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
              <span className="seg-text">{o.label}</span>
            </button>
          );
        })}
      </div>
      {help && <p className="field-help">{help}</p>}
    </div>
  );
}

export function NumberInput({
  label,
  value,
  onChange,
  unit,
  min = 1,
  max = 100000,
  invalid,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  unit?: string;
  min?: number;
  max?: number;
  invalid?: boolean;
}) {
  const id = useId();
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <div className="input-unit">
        <input
          id={id}
          className="input"
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          value={Number.isFinite(value) ? value : ''}
          aria-invalid={invalid || !Number.isFinite(value) || value < min || value > max}
          onChange={(e) => onChange(e.target.value === '' ? NaN : Number(e.target.value))}
        />
        {unit && <span>{unit}</span>}
      </div>
    </div>
  );
}

export function Slider({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  format = (v: number) => String(v),
  help,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  min: number;
  max: number;
  step?: number;
  format?: (v: number) => string;
  help?: ReactNode;
}) {
  const id = useId();
  const fill = `${((value - min) / (max - min)) * 100}%`;
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>
        <span>{label}</span>
        <span className="value">{format(value)}</span>
      </label>
      <input id={id} className="range" type="range" min={min} max={max} step={step} value={value} style={{ ['--fill' as string]: fill }} onChange={(e) => onChange(Number(e.target.value))} />
      {help && <p className="field-help">{help}</p>}
    </div>
  );
}

export function Select<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  const id = useId();
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <select id={id} className="select" value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function Checkbox({ label, checked, onChange }: { label: ReactNode; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

export function Presets<T>({ items, isActive, onPick, label }: { items: { label: string; value: T }[]; isActive: (v: T) => boolean; onPick: (v: T) => void; label: string }) {
  return (
    <div className="presets" role="group" aria-label={label}>
      {items.map((p) => (
        <button key={p.label} type="button" className="preset" aria-pressed={isActive(p.value)} onClick={() => onPick(p.value)}>
          {p.label}
        </button>
      ))}
    </div>
  );
}

export function Notice({ tone = 'info', children }: { tone?: 'info' | 'error' | 'success'; children: ReactNode }) {
  const IconC = tone === 'error' ? Alert : tone === 'success' ? Check : Info;
  return (
    <motion.div className={`notice notice-${tone}`} role={tone === 'error' ? 'alert' : 'status'} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
      <IconC />
      <div>{children}</div>
    </motion.div>
  );
}
