import type { Dict } from '@/lib/i18n';
import { fill } from '@/lib/i18n';
import type { Locale } from '@/lib/i18n/config';
import { formatCount, type PublicStats } from '@/lib/stats';

/** Four live numbers set along the horizon like tick marks. Shows an em dash, never a made-up number, when the API is unreachable. */
export function StatsBar({ t, locale, stats }: { t: Dict; locale: Locale; stats: PublicStats | null }) {
  const items = [
    { label: t.home.stats.servers, value: stats?.servers ?? null },
    { label: t.home.stats.members, value: stats?.members ?? null },
    { label: t.home.stats.attacks, value: stats?.attacksBlocked ?? null },
    { label: t.home.stats.levels, value: stats?.levelsEarned ?? null },
  ];
  const time = stats ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(stats.generatedAt)) : null;
  return (
    <section aria-label={t.home.statsLabel} className="mx-auto max-w-page px-5">
      <dl className="grid grid-cols-2 gap-y-8 md:grid-cols-4">
        {items.map((it) => (
          <div key={it.label} className="border-l border-line pl-4">
            <dd className="font-display text-step-3 font-bold tabular-nums">{it.value === null ? <span aria-label="–">–</span> : formatCount(it.value, locale)}</dd>
            <dt className="text-step--1 text-muted">{it.label}</dt>
          </div>
        ))}
      </dl>
      <p className="mt-6 text-step--1 text-muted">{stats && time ? fill(t.home.stats.updated, { time }) : t.home.stats.unavailable}</p>
    </section>
  );
}
