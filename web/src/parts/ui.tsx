import { useEffect, useId, useState, type ReactNode } from 'react';
import { CaretRight, WarningCircle } from '@phosphor-icons/react';

export function Page({ title, sub, side, children }: { title: string; sub?: ReactNode; side?: ReactNode; children: ReactNode }) {
  return <div className="page"><div className="page-top"><div><h2>{title}</h2>{sub ? <p className="sub">{sub}</p> : null}</div>{side}</div>{children}</div>;
}
/** Nothing here yet: says why, and offers the next step. */
export const Empty = ({ title, children, act }: { title: string; children?: ReactNode; act?: ReactNode }) => <div className="empty"><h3>{title}</h3>{children ? <p>{children}</p> : null}{act ? <div className="row">{act}</div> : null}</div>;
export const Trouble = ({ what, why, retry }: { what: string; why?: string; retry?(): void }) => <div className="trouble" role="alert"><WarningCircle size={18} /><div><b>{what}</b>{why ? <p>{why}</p> : null}</div>{retry ? <button onClick={retry}>Try again</button> : null}</div>;
export const Loading = ({ what }: { what: string }) => { const [show, set] = useState(false); useEffect(() => { const t = setTimeout(() => set(true), 250); return () => clearTimeout(t); }, []); return show ? <p className="muted" role="status">Loading {what}…</p> : null; };

export function Switch({ on, set, label, hint, disabled }: { on: boolean; set(v: boolean): void; label: string; hint?: ReactNode; disabled?: boolean }) {
  const id = useId(); return <div className="setting"><div><label htmlFor={id}>{label}</label>{hint ? <p id={id + 'h'}>{hint}</p> : null}</div><button id={id} type="button" role="switch" aria-checked={on} aria-describedby={hint ? id + 'h' : undefined} className="switch" disabled={disabled} onClick={() => set(!on)} /></div>;
}
export function Pick<T extends string>({ value, set, options, label, hint }: { value: T; set(v: T): void; options: readonly (readonly [T, string])[]; label: string; hint?: ReactNode }) {
  const id = useId(); return <div className="setting"><div><label htmlFor={id}>{label}</label>{hint ? <p>{hint}</p> : null}</div><select id={id} className="field" value={value} onChange={(e) => set(e.target.value as T)}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>;
}
/** Saves when you leave the box or press Enter. */
export function Text({ value, set, label, hint, type = 'text', placeholder, min, max, unit, lines, mono }: { value: string | number; set(v: string): void; label: string; hint?: ReactNode; type?: 'text' | 'number' | 'time'; placeholder?: string; min?: number; max?: number; unit?: string; lines?: number; mono?: boolean }) {
  const id = useId(), [v, setV] = useState(String(value)); useEffect(() => setV(String(value)), [value]);
  const save = () => { if (v === String(value)) return; if (type === 'number') { const n = Number(v); if (!Number.isFinite(n) || v === '') return setV(String(value)); const c = Math.min(max ?? n, Math.max(min ?? n, Math.round(n))); setV(String(c)); return set(String(c)); } set(v); };
  const p = { id, className: 'field' + (mono ? ' mono' : ''), value: v, placeholder, onBlur: save };
  return <div className={'setting' + (lines ? ' tall' : '')}><div><label htmlFor={id}>{label}</label>{hint ? <p>{hint}</p> : null}</div>{lines ? <textarea {...p} rows={lines} onChange={(e) => setV(e.target.value)} /> : <span className="with-unit"><input {...p} type={type} min={min} max={max} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />{unit ? <i>{unit}</i> : null}</span>}</div>;
}
/** A button that asks once more before doing something that cannot be taken back. */
export function Sure({ children, sure, run, className = 'quiet', label }: { children: ReactNode; sure: string; run(): void; className?: string; label?: string }) {
  const [ask, set] = useState(false); useEffect(() => { if (!ask) return; const t = setTimeout(() => set(false), 4000); return () => clearTimeout(t); }, [ask]);
  return <button type="button" className={ask ? 'danger' : className} aria-label={ask ? undefined : label} onClick={() => { if (ask) { set(false); run(); } else set(true); }}>{ask ? sure : children}</button>;
}
export function Fold({ title, children, open = false, note }: { title: ReactNode; children: ReactNode; open?: boolean; note?: ReactNode }) {
  const [on, set] = useState(open); return <div className={'fold' + (on ? ' on' : '')}><button type="button" className="fold-top" aria-expanded={on} onClick={() => set(!on)}><CaretRight aria-hidden="true" size={13} weight="bold" /><span>{title}</span>{note ? <i>{note}</i> : null}</button>{on ? <div className="fold-body">{children}</div> : null}</div>;
}
/** Re-draws once a second while `on`, for running clocks. */
export function useNow(on = true, every = 1000): number { const [n, set] = useState(Date.now()); useEffect(() => { if (!on) return; set(Date.now()); const t = setInterval(() => set(Date.now()), every); return () => clearInterval(t); }, [on, every]); return n; }
/** Loads once, again when `keys` change. */
export function useLoad<T>(f: () => Promise<T>, keys: unknown[]): { data?: T; error?: string; again(): void; loading: boolean } {
  const [s, set] = useState<{ data?: T; error?: string; loading: boolean }>({ loading: true }), [n, more] = useState(0);
  useEffect(() => { let on = true; set((x) => ({ ...x, loading: true })); f().then((data) => on && set({ data, loading: false }), (e: Error) => on && set((x) => ({ data: x.data, error: e.message, loading: false }))); return () => { on = false; }; }, [...keys, n]); // eslint-disable-line
  return { ...s, again: () => more((x) => x + 1) };
}
