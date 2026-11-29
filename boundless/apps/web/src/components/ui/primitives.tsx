'use client';
import { forwardRef, useId } from 'react';
import type { ButtonHTMLAttributes, HTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react';
import { cx } from '@/lib/cx';
import { AlertIcon } from './icons';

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
interface FieldProps { label: string; hint?: string; error?: string; children: (ids: { id: string; describedBy: string | undefined; invalid: boolean }) => ReactNode }

export function Field({ label, hint, error, children }: FieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-step--1 font-semibold">{label}</label>
      {children({ id, describedBy, invalid: Boolean(error) })}
      {hint && !error ? <p id={hintId} className="text-step--1 text-muted">{hint}</p> : null}
      {error ? <p id={errorId} className="flex items-center gap-1.5 text-step--1 text-danger"><AlertIcon width={14} height={14} />{error}</p> : null}
    </div>
  );
}

const controlClass = 'h-11 w-full rounded-control border bg-bg px-3 text-ink placeholder:text-muted transition-colors duration-[var(--dur-fast)] focus:border-accent focus:outline-none focus:shadow-focus disabled:cursor-not-allowed disabled:opacity-50';

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> { label: string; hint?: string; error?: string }
export function Input({ label, hint, error, className, ...rest }: InputProps) {
  return (
    <Field label={label} hint={hint} error={error}>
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
        <select id={id} aria-describedby={describedBy} aria-invalid={invalid || undefined} {...rest} className={cx(controlClass, 'appearance-none bg-[length:1rem] pr-9', invalid ? 'border-danger' : 'border-edge', className)}>
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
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
        className={cx('relative h-7 w-12 shrink-0 rounded-full border transition-colors duration-[var(--dur-base)] disabled:cursor-not-allowed disabled:opacity-50', checked ? 'border-accent bg-accent' : 'border-edge bg-raised')}>
        <span aria-hidden className={cx('absolute top-0.5 h-5 w-5 rounded-full transition-[left] duration-[var(--dur-base)] ease-out', checked ? 'left-[1.4rem] bg-on-accent' : 'left-0.5 bg-muted')} />
      </button>
      {hideLabel ? null : <label htmlFor={id} className="text-step-0">{label}</label>}
    </span>
  );
}

/* ---------- Card, Badge, Kbd ---------- */
export function Card({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div {...rest} className={cx('rounded-panel border border-line bg-surface p-5', className)} />;
}

export type BadgeTone = 'neutral' | 'accent' | 'ok' | 'warn' | 'danger' | 'info';
const badgeTones: Record<BadgeTone, string> = {
  neutral: 'border-line text-muted',
  accent: 'border-accent/50 text-accent',
  ok: 'border-ok/50 text-ok',
  warn: 'border-warn/50 text-warn',
  danger: 'border-danger/50 text-danger',
  info: 'border-info/50 text-info',
};
export function Badge({ tone = 'neutral', children }: { tone?: BadgeTone; children: ReactNode }) {
  return <span className={cx('inline-flex items-center rounded-full border px-2.5 py-0.5 text-step--1 font-semibold', badgeTones[tone])}>{children}</span>;
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded border border-line bg-raised px-1.5 py-0.5 font-mono text-step--1">{children}</kbd>;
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

export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-panel border border-dashed border-line p-6">
      <h3 className="text-step-1">{title}</h3>
      <p className="max-w-prose text-muted">{body}</p>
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
