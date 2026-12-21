import type { ReactNode } from 'react';
import { Lock } from 'lucide-react';
import { Badge, Skeleton, type BadgeTone } from '@/components/ui/primitives';
import { cx } from '@/lib/cx';

/**
 * The few presentational pieces every dashboard page shares, so spacing, type and borders stay identical from page to page.
 * Nothing here fetches or stores anything: it only lays out what the page already knows.
 */

/** Page title with an optional eyebrow (the section), a one-line description and actions on the right. */
export function PageHeader({ title, description, eyebrow, actions }: { title: string; description?: string | undefined; eyebrow?: string | undefined; actions?: ReactNode }) {
  return (
    <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow ? <p className="mb-1 text-step--1 font-semibold text-accent">{eyebrow}</p> : null}
        <h1 className="text-step-2 font-bold leading-tight">{title}</h1>
        {description ? <p className="mt-1.5 max-w-prose text-step--1 text-muted sm:text-step-0">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

/** Heading of a block on a page, with room for a count or a control on the right. */
export function SectionHeader({ id, title, description, aside }: { id?: string; title: string; description?: string; aside?: ReactNode }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3">
      <div className="min-w-0">
        <h2 id={id} className="text-step-0 font-semibold">{title}</h2>
        {description ? <p className="mt-0.5 text-step--1 text-muted">{description}</p> : null}
      </div>
      {aside ? <div className="shrink-0 text-step--1 text-muted">{aside}</div> : null}
    </div>
  );
}

/** A number the page really has, with its label. Only used for values that come from the bot. */
export function StatCard({ label, value, hint, icon }: { label: string; value: ReactNode; hint?: string | undefined; icon?: ReactNode }) {
  return (
    <div className="min-w-0 rounded-panel border border-line bg-gradient-to-b from-raised/50 to-surface p-3 shadow-card sm:p-4">
      <p className="flex items-center gap-2 text-step--1 text-muted">{icon ? <span aria-hidden className="hidden shrink-0 sm:block">{icon}</span> : null}<span className="min-w-0 truncate">{label}</span></p>
      <p className="mt-1.5 text-step-1 font-bold leading-none tabular-nums sm:mt-2 sm:text-step-2">{value}</p>
      {hint ? <p className="mt-1.5 hidden truncate text-step--1 text-muted sm:block">{hint}</p> : null}
    </div>
  );
}

export type Status = 'on' | 'off' | 'locked' | 'pending' | 'applied' | 'refused';
const STATUS_TONE: Record<Status, BadgeTone> = { on: 'ok', off: 'neutral', locked: 'warn', pending: 'warn', applied: 'ok', refused: 'danger' };

/** State as a word, a dot and a color together, so color is never the only signal. */
export function StatusBadge({ status, children }: { status: Status; children: ReactNode }) {
  return status === 'locked'
    ? <Badge tone="warn"><Lock aria-hidden size={12} />{children}</Badge>
    : <Badge tone={STATUS_TONE[status]} dot>{children}</Badge>;
}

/** A titled card holding a list of settings rows. */
export function SettingsGroup({ title, description, icon, aside, children, className, id }: { title?: string; description?: string; icon?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string; id?: string }) {
  return (
    <section aria-labelledby={title ? id : undefined} className={cx('rounded-panel border border-line bg-surface shadow-card', className)}>
      {title ? (
        <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-4 sm:px-5">
          <div className="flex min-w-0 items-start gap-3">
            {icon ? <span aria-hidden className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-control bg-raised text-muted">{icon}</span> : null}
            <div className="min-w-0">
              <h2 id={id} className="text-step-0 font-semibold">{title}</h2>
              {description ? <p className="mt-0.5 text-step--1 text-muted">{description}</p> : null}
            </div>
          </div>
          {aside}
        </div>
      ) : null}
      <div className="divide-y divide-line px-4 sm:px-5">{children}</div>
    </section>
  );
}

/** One line inside a SettingsGroup: the name and help text on the left, the control on the right (below it on very narrow screens when `stack`). */
export function SettingsRow({ label, description, control, stack }: { label: ReactNode; description?: ReactNode; control?: ReactNode; stack?: boolean }) {
  return (
    <div className={cx('flex gap-x-4 gap-y-3 py-4', stack ? 'flex-col sm:flex-row sm:items-center sm:justify-between' : 'items-center justify-between')}>
      <div className="min-w-0">
        <p className="font-semibold leading-snug">{label}</p>
        {description ? <p className="mt-0.5 text-step--1 text-muted">{description}</p> : null}
      </div>
      {control ? <div className={cx('flex shrink-0 items-center gap-3', stack && 'max-sm:w-full')}>{control}</div> : null}
    </div>
  );
}

/** Placeholder with the shape of a card list or table, shown while a list loads. */
export function ListSkeleton({ label, rows = 4 }: { label: string; rows?: number }) {
  return (
    <div role="status" aria-live="polite" className="overflow-hidden rounded-panel border border-line bg-surface">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-4 border-b border-line px-4 py-4 last:border-b-0">
          <Skeleton className="h-4 w-28 shrink-0" /><Skeleton className="h-4 w-20 shrink-0" /><Skeleton className="hidden h-4 flex-1 sm:block" />
        </div>
      ))}
    </div>
  );
}
