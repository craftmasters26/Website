'use client';
import { forwardRef, useId } from 'react';
import type { ButtonHTMLAttributes, HTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react';
import { cx } from '@/lib/cx';
import { Inbox } from 'lucide-react';
import { AlertIcon, ChevronDownIcon } from './icons';

/* ---------- Button ---------- */
import { buttonClass, type ButtonSize, type ButtonVariant } from '@/lib/buttonClass';
export { buttonClass };
export type { ButtonSize, ButtonVariant };

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button({ variant, size, loading, disabled, className, children, ...rest }, ref) {
  return (
    <button ref={ref} type="button" {...rest} disabled={disabled || loading} aria-busy={loading || undefined} className={buttonClass(variant, size, className)}>
      {loading ? <span aria-hidden className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" /> : null}
      {children}
    </button>
  );
});

/* ---------- Field wrapper, Input, Select ---------- */
interface FieldProps { label: string; hint?: string; error?: string; /** Keep the label for screen readers but do not show it: for a field already titled by the wrapper around it. */ hideLabel?: boolean; children: (ids: { id: string; describedBy: string | undefined; invalid: boolean }) => ReactNode }

export function Field({ label, hint, error, hideLabel, children }: FieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={cx('text-step--1 font-semibold', hideLabel && 'sr-only')}>{label}</label>
      {children({ id, describedBy, invalid: Boolean(error) })}
      {hint && !error ? <p id={hintId} className="text-step--1 text-muted">{hint}</p> : null}
      {error ? <p id={errorId} className="flex items-center gap-1.5 text-step--1 text-danger"><AlertIcon width={14} height={14} />{error}</p> : null}
    </div>
  );
}

const controlClass = 'h-11 w-full rounded-control border bg-bg px-3 text-ink placeholder:text-muted transition-colors duration-[var(--dur-fast)] focus:border-accent focus:outline-none focus:shadow-focus disabled:cursor-not-allowed disabled:opacity-50';

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> { label: string; hint?: string; error?: string; hideLabel?: boolean }
export function Input({ label, hint, error, hideLabel, className, ...rest }: InputProps) {
  return (
    <Field label={label} hint={hint} error={error} hideLabel={hideLabel}>
      {({ id, describedBy, invalid }) => <input id={id} aria-describedby={describedBy} aria-invalid={invalid || undefined} {...rest} className={cx(controlClass, invalid ? 'border-danger' : 'border-edge', className)} />}
    </Field>
  );
}

export interface SelectOption { value: string; label: string }
export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id'> { label: string; options: readonly SelectOption[]; hint?: string; error?: string }
export function Select({ label, options, hint, error, className, ...rest }: SelectProps) {
  return (
    <Field label={label} hint={hint} error={error}>
      {({ id, describedBy, invalid }) => (
        <div className="relative">
          <select id={id} aria-describedby={describedBy} aria-invalid={invalid || undefined} {...rest} className={cx(controlClass, 'appearance-none truncate pr-10', invalid ? 'border-danger' : 'border-edge', className)}>
            {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <ChevronDownIcon width={16} height={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted" />
        </div>
      )}
    </Field>
  );
}

/* ---------- Toggle (switch) ---------- */
export interface ToggleProps { checked: boolean; onChange: (next: boolean) => void; label: string; disabled?: boolean; hideLabel?: boolean }
export function Toggle({ checked, onChange, label, disabled, hideLabel }: ToggleProps) {
  const id = useId();
  return (
    <span className="inline-flex items-center gap-3">
      <button id={id} type="button" role="switch" aria-checked={checked} aria-label={hideLabel ? label : undefined} disabled={disabled} onClick={() => onChange(!checked)}
        className={cx('relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors duration-[var(--dur-base)] before:absolute before:-inset-x-1 before:-inset-y-2 before:content-[\'\'] disabled:cursor-not-allowed disabled:opacity-50', checked ? 'border-accent bg-accent' : 'border-edge bg-raised')}>
        <span aria-hidden className={cx('pointer-events-none block h-5 w-5 rounded-full transition-transform duration-[var(--dur-base)] ease-out', checked ? 'translate-x-6 bg-on-accent' : 'translate-x-0.5 bg-muted')} />
      </button>
      {hideLabel ? null : <label htmlFor={id} className="text-step-0">{label}</label>}
    </span>
  );
}

/* ---------- Checkbox: the native control, tinted with the accent, with a label that is part of the tap target ---------- */
export function Checkbox({ checked, onChange, label, disabled, className }: { checked: boolean; onChange: (next: boolean) => void; label: ReactNode; disabled?: boolean; className?: string }) {
  return (
    <label className={cx('flex min-h-[2.5rem] cursor-pointer items-center gap-3 rounded-control px-2 py-1.5 transition-colors duration-[var(--dur-fast)] hover:bg-raised has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50', className)}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="h-5 w-5 shrink-0 accent-accent" />
      <span className="min-w-0 text-step--1 leading-snug">{label}</span>
    </label>
  );
}

/* ---------- Card, Badge, Kbd ---------- */
export function Card({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div {...rest} className={cx('rounded-panel border border-line bg-surface p-5 shadow-card', className)} />;
}

export type BadgeTone = 'neutral' | 'accent' | 'ok' | 'warn' | 'danger' | 'info';
const badgeTones: Record<BadgeTone, string> = {
  neutral: 'border-line text-muted',
  accent: 'border-accent/50 bg-accent/[0.08] text-accent',
  ok: 'border-ok/50 bg-ok/[0.08] text-ok',
  warn: 'border-warn/50 bg-warn/[0.08] text-warn',
  danger: 'border-danger/50 bg-danger/[0.08] text-danger',
  info: 'border-info/50 bg-info/[0.08] text-info',
};
export function Badge({ tone = 'neutral', dot, children }: { tone?: BadgeTone; /** A small colored dot before the text, so state is not carried by color alone together with the words. */ dot?: boolean; children: ReactNode }) {
  return (
    <span className={cx('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-step--1 font-semibold', badgeTones[tone])}>
      {dot ? <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" /> : null}
      {children}
    </span>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="whitespace-nowrap rounded border border-line bg-raised px-1.5 py-0.5 font-mono text-step--1">{children}</kbd>;
}

/* ---------- Skeleton, Empty, Loading, Error ---------- */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cx('skeleton rounded-control', className ?? 'h-4 w-full')} />;
}

export function LoadingState({ label }: { label: string }) {
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-3 rounded-panel border border-line bg-surface p-5">
      <span className="sr-only">{label}</span>
      <Skeleton className="h-5 w-1/3" /><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-5/6" />
    </div>
  );
}

/** Plain by default. Pass `icon` (use `true` for the default) for the centered dashboard version with an icon tile. */
export function EmptyState({ title, body, action, icon }: { title: string; body: string; action?: ReactNode; icon?: ReactNode | true }) {
  if (icon !== undefined) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-panel border border-dashed border-line px-6 py-10 text-center">
        <span aria-hidden className="mb-1 grid h-11 w-11 place-items-center rounded-full bg-raised text-muted">{icon === true ? <Inbox size={20} /> : icon}</span>
        <h3 className="text-step-0 font-semibold">{title}</h3>
        {body ? <p className="max-w-prose text-step--1 text-muted">{body}</p> : null}
        {action ? <div className="mt-2">{action}</div> : null}
      </div>
    );
  }
  return (
    <div className="flex flex-col items-start gap-3 rounded-panel border border-dashed border-line p-6">
      <h3 className="text-step-1">{title}</h3>
      {body ? <p className="max-w-prose text-muted">{body}</p> : null}
      {action}
    </div>
  );
}

/** Says what failed and what to do next. Never apologizes and never hides the reason. */
export function ErrorState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-panel border border-danger/50 bg-danger/5 p-6">
      <h3 className="flex items-center gap-2 text-step-1 text-danger"><AlertIcon />{title}</h3>
      <p className="max-w-prose">{body}</p>
      {action}
    </div>
  );
}

/* ---------- Textarea ---------- */
export interface TextareaProps extends Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'id'> { label: string; hint?: string; error?: string }
export function Textarea({ label, hint, error, className, ...rest }: TextareaProps) {
  return (
    <Field label={label} hint={hint} error={error}>
      {({ id, describedBy, invalid }) => <textarea id={id} aria-describedby={describedBy} aria-invalid={invalid || undefined} rows={6} {...rest} className={cx(controlClass, 'h-auto min-h-[8rem] py-2.5', invalid ? 'border-danger' : 'border-edge', className)} />}
    </Field>
  );
}
