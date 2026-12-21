'use client';
import { useState, type ReactNode } from 'react';
import { LADDER_ACTIONS, type LadderAction } from '@boundless/shared';
import { Select, Toggle } from '@/components/ui/primitives';
import { cx } from '@/lib/cx';

/**
 * Small pieces shared by the AutoMod and Anti-nuke pages: a titled panel, a switch with its sentence, an action picker and a
 * duration box with a unit. Like the Leveling page, text is written here in English.
 */

export function Panel({ title, children, className, dashed }: { title: ReactNode; children?: ReactNode; className?: string; dashed?: boolean }) {
  return (
    <div className={cx('flex min-w-0 flex-col gap-4 rounded-panel border bg-surface p-4 shadow-card sm:p-5', dashed ? 'border-dashed border-edge' : 'border-line', className)}>
      <h3 className="text-step-0 font-semibold">{title}</h3>
      {children}
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-step--1 font-semibold">{label}{hint ? <span title={hint} aria-label={hint} className="ml-1.5 inline-flex h-4 w-4 cursor-help items-center justify-center rounded-full border border-info/60 text-[10px] text-info">i</span> : null}</p>
      {children}
    </div>
  );
}

/** A switch and the sentence it controls. */
export function Check({ label, checked, onChange, disabled, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; hint?: string }) {
  return (
    <div className="flex items-start gap-3 rounded-control py-1" title={hint}>
      <Toggle checked={checked} onChange={onChange} label={label} hideLabel disabled={disabled} />
      <span className="min-w-0 pt-1 text-step--1 leading-snug">{label}</span>
    </div>
  );
}

export const ACTION_LABEL: Record<LadderAction, string> = { delete: 'Delete message', warn: 'Warn', timeout: 'Timeout', kick: 'Kick', ban: 'Ban' };

export function ActionSelect({ value, onChange, disabled, label = 'Trigger Action' }: { value: LadderAction; onChange: (v: LadderAction) => void; disabled?: boolean; label?: string }) {
  return <Select label={label} value={value} disabled={disabled} options={LADDER_ACTIONS.map((a) => ({ value: a, label: ACTION_LABEL[a] }))} onChange={(e) => onChange(e.target.value as LadderAction)} />;
}

const UNITS = [
  { id: 'minute', label: 'minute', size: 1 },
  { id: 'hour', label: 'hour', size: 60 },
  { id: 'day', label: 'day', size: 1440 },
] as const;

export function formatMinutes(m: number): string {
  if (m % 1440 === 0 && m >= 1440) return `${m / 1440} day${m === 1440 ? '' : 's'}`;
  if (m % 60 === 0 && m >= 60) return `${m / 60} hour${m === 60 ? '' : 's'}`;
  return `${m} minute${m === 1 ? '' : 's'}`;
}

/**
 * The length of a timeout, with a unit. 0 means "use the automatic timeout": the badge then shows what that is.
 * The value is kept in minutes; the unit only changes how it is typed.
 */
export function DurationField({ value, onChange, autoMinutes, disabled, max = 40_320, label = 'Action Duration' }: { value: number; onChange: (minutes: number) => void; autoMinutes?: number; disabled?: boolean; max?: number; label?: string }) {
  const start = value > 0 && value % 1440 === 0 ? 'day' : value > 0 && value % 60 === 0 ? 'hour' : 'minute';
  const [unit, setUnit] = useState<(typeof UNITS)[number]['id']>(start);
  const size = UNITS.find((u) => u.id === unit)?.size ?? 1;
  const shown = value === 0 ? 0 : value / size;
  const effective = value > 0 ? value : autoMinutes;
  return (
    <div className="flex flex-col gap-1.5">
      <p className="flex items-center gap-2 text-step--1 font-semibold">
        {label}
        {effective !== undefined ? <span className="rounded-full bg-info/15 px-2 py-0.5 text-[11px] font-normal text-info">{formatMinutes(effective)}</span> : null}
      </p>
      <div className="flex gap-2">
        <input type="number" aria-label={label} min={0} max={Math.floor(max / size)} step={1} value={Number.isFinite(shown) ? shown : 0} disabled={disabled}
          className="h-11 min-w-0 flex-1 rounded-control border border-edge bg-bg px-3 text-ink focus:border-accent focus:outline-none focus:shadow-focus disabled:opacity-50"
          onChange={(e) => { const n = Math.floor(Number(e.target.value)); onChange(Number.isFinite(n) && n >= 0 ? Math.min(max, n * size) : 0); }} />
        <select aria-label={`${label} unit`} value={unit} disabled={disabled} className="h-11 rounded-control border border-edge bg-bg px-2 text-ink focus:border-accent focus:outline-none focus:shadow-focus disabled:opacity-50" onChange={(e) => setUnit(e.target.value as (typeof UNITS)[number]['id'])}>
          {UNITS.map((u) => <option key={u.id} value={u.id}>{u.label}{shown === 1 ? '' : 's'}</option>)}
        </select>
      </div>
    </div>
  );
}

/** A plain tab strip. */
export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: ReadonlyArray<{ id: T; label: string }> }) {
  return (
    <div role="tablist" className="inline-flex max-w-full flex-wrap gap-1 rounded-control border border-line bg-raised p-1">
      {items.map((i) => (
        <button key={i.id} type="button" role="tab" aria-selected={value === i.id} onClick={() => onChange(i.id)}
          className={cx('min-h-10 rounded-control px-4 py-1.5 text-step--1 font-semibold transition-colors duration-[var(--dur-fast)]', value === i.id ? 'bg-accent text-on-accent' : 'text-muted hover:text-ink')}>{i.label}</button>
      ))}
    </div>
  );
}

export function SoonPanel({ title }: { title: string }) {
  return (
    <Panel title={title} dashed className="items-center justify-center py-10 text-center">
      <p className="text-step-1 font-bold uppercase tracking-wide text-muted">Soon</p>
    </Panel>
  );
}

/** Sets a value deep inside a plain object without touching the original. */
export function setIn<T>(obj: T, path: readonly string[], value: unknown): T {
  if (path.length === 0) return value as T;
  const [head, ...rest] = path as [string, ...string[]];
  const base = (obj ?? {}) as Record<string, unknown>;
  return { ...base, [head]: setIn(base[head], rest, value) } as T;
}
