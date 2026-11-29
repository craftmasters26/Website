'use client';
import type { ReactNode } from 'react';
import { cx } from '@/lib/cx';
import { DEFAULT_FEATURE_LABELS, describeUsage, statusText, type FeatureRowLabels, type FeatureStatus } from '@/lib/featureRow';
import { CheckIcon, CrossIcon, LockIcon } from './icons';
import { Tooltip } from './overlay';

export interface FeatureRowProps {
  label: string;
  description?: string;
  status: FeatureStatus;
  /** True only for a protected module the current user may not change. Use `isLocked()` to compute it. */
  locked?: boolean;
  labels?: FeatureRowLabels;
  /** Optional control (a toggle or a button) placed after the status. */
  control?: ReactNode;
}

/** Label on the left, status on the right: check = on, cross = off, `3 / 25` = usage. No plan or payment wording exists here. */
export function FeatureRow({ label, description, status, locked, labels = DEFAULT_FEATURE_LABELS, control }: FeatureRowProps) {
  const text = statusText(status, labels);
  return (
    <div className="flex items-center justify-between gap-4 border-b border-line py-3.5 last:border-b-0">
      <div className="min-w-0">
        <p className="font-semibold">{label}</p>
        {description ? <p className="text-step--1 text-muted">{description}</p> : null}
      </div>
      <div className="flex shrink-0 items-center gap-3">
        {locked ? (
          <Tooltip content={labels.locked}>
            <span tabIndex={0} role="img" aria-label={labels.locked} className="inline-flex h-9 w-9 items-center justify-center rounded-control border border-line text-muted"><LockIcon /></span>
          </Tooltip>
        ) : null}
        <StatusMark status={status} text={text} />
        {control}
      </div>
    </div>
  );
}

function StatusMark({ status, text }: { status: FeatureStatus; text: string }) {
  if (status.kind === 'count') {
    const u = describeUsage(status.used, status.max);
    return (
      <span title={text} className={cx('min-w-[4.5rem] rounded-full border px-3 py-1 text-center font-mono text-step--1', u.atLimit ? 'border-warn/60 text-warn' : 'border-line text-ink')}>
        <span aria-hidden>{u.label}</span><span className="sr-only">{text}</span>
      </span>
    );
  }
  const on = status.kind === 'enabled';
  return (
    <span className={cx('inline-flex h-8 w-8 items-center justify-center rounded-full', on ? 'bg-ok/15 text-ok' : 'bg-danger/15 text-danger')}>
      {on ? <CheckIcon /> : <CrossIcon />}<span className="sr-only">{text}</span>
    </span>
  );
}
