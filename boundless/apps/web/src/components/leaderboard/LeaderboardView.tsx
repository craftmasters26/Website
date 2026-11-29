import { Badge, Card, EmptyState, Input } from '@/components/ui/primitives';
import { buttonClass } from '@/lib/buttonClass';
import { fill, type Dict } from '@/lib/i18n';
import type { PublicBoard, PublicMember } from '@/lib/leaderboardData';

export function boardHref(basePath: string, page: number, q: string): string {
  const p = new URLSearchParams();
  if (q) p.set('q', q);
  if (page > 1) p.set('page', String(page));
  const s = p.toString();
  return s ? `${basePath}?${s}` : basePath;
}

interface Props { board: PublicBoard; q: string; t: Dict['leaderboard']; basePath: string; locale: string }

function MemberName({ m, t }: { m: PublicMember; t: Props['t'] }) {
  return <>{m.name ?? fill(t.memberFallback, { id: m.userId.slice(-4) })}</>;
}

function Avatar({ m, size }: { m: PublicMember; size: number }) {
  const cls = 'shrink-0 rounded-full bg-raised object-cover';
  // eslint-disable-next-line @next/next/no-img-element -- Discord CDN images; fixed size, lazy.
  return m.avatarUrl ? <img src={m.avatarUrl} alt="" width={size} height={size} loading="lazy" decoding="async" referrerPolicy="no-referrer" className={cls} style={{ width: size, height: size }} /> : <span aria-hidden="true" className={`${cls} inline-flex items-center justify-center font-bold text-muted`} style={{ width: size, height: size }}>{(m.name ?? '#').slice(0, 1).toUpperCase()}</span>;
}

function RankCard({ m, t, locale, big }: { m: PublicMember; t: Props['t']; locale: string; big?: boolean }) {
  const pct = Math.round(m.progress.fraction * 100);
  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <Avatar m={m} size={big ? 56 : 40} />
        <div className="min-w-0">
          <p className="truncate font-display text-step-1 font-bold"><MemberName m={m} t={t} /></p>
          <p className="text-step--1 text-muted">{fill(t.rank, { rank: m.rank })}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="accent">{fill(t.level, { level: m.level })}</Badge>
        <Badge>{fill(t.xp, { xp: m.xp.toLocaleString(locale) })}</Badge>
      </div>
      <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={fill(t.progress, { into: m.progress.into.toLocaleString(locale), needed: m.progress.needed.toLocaleString(locale) })} className="h-2 overflow-hidden rounded-full bg-raised">
        <div className="h-full bg-accent" style={{ width: `${pct}%` }} />
      </div>
    </Card>
  );
}

/** The public page body: header, search, top three, the ranked list and paging. Server-rendered, no client JavaScript. */
export function LeaderboardView({ board, q, t, basePath, locale }: Props) {
  const podium = board.page === 1 && q === '' ? board.rows.slice(0, 3) : [];
  const rest = board.rows.slice(podium.length);
  return (
    <div className="mx-auto max-w-page px-5 pb-16">
      <header className="overflow-hidden rounded-panel border border-line bg-surface">
        {board.bannerUrl ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={board.bannerUrl} alt="" width={600} height={150} decoding="async" referrerPolicy="no-referrer" className="h-32 w-full object-cover md:h-44" /> : null}
        <div className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div className="flex min-w-0 items-center gap-4">
            {board.iconUrl ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={board.iconUrl} alt="" width={64} height={64} decoding="async" referrerPolicy="no-referrer" className="h-16 w-16 rounded-panel bg-raised" /> : null}
            <div className="min-w-0">
              <h1 className="truncate text-step-3">{board.name || t.title}</h1>
              <p className="text-muted">{t.title} · {fill(t.members, { count: board.total.toLocaleString(locale) })}</p>
            </div>
          </div>
          {board.joinUrl ? <a href={board.joinUrl} target="_blank" rel="noopener noreferrer nofollow" className={buttonClass('primary', 'md')}>{t.join}</a> : null}
        </div>
      </header>

      <form method="get" action={basePath} role="search" className="mt-6 flex flex-wrap items-end gap-3">
        <div className="min-w-[14rem] flex-1"><Input label={t.searchLabel} name="q" type="search" defaultValue={q} maxLength={32} placeholder={t.searchPlaceholder} autoComplete="off" /></div>
        <button type="submit" className={buttonClass('secondary', 'md')}>{t.searchButton}</button>
        {q ? <a href={basePath} className={buttonClass('ghost', 'md')}>{t.clear}</a> : null}
      </form>

      {board.rows.length === 0 ? (
        <div className="mt-8"><EmptyState title={q ? t.noResults : t.empty} body="" /></div>
      ) : (
        <>
          {podium.length > 0 ? (
            <section aria-label={t.topMembers} className="mt-8">
              <h2 className="mb-4 text-step-1">{t.topMembers}</h2>
              <ol className="grid gap-4 sm:grid-cols-3">{podium.map((m) => <li key={m.userId}><RankCard m={m} t={t} locale={locale} big /></li>)}</ol>
            </section>
          ) : null}
          {rest.length > 0 ? (
            <ol className="mt-8 grid gap-3" start={rest[0]?.rank}>{rest.map((m) => <li key={m.userId}><RankCard m={m} t={t} locale={locale} /></li>)}</ol>
          ) : null}
        </>
      )}

      {board.pages > 1 ? (
        <nav aria-label={fill(t.pageOf, { page: board.page, pages: board.pages })} className="mt-8 flex items-center justify-between gap-4">
          {board.page > 1 ? <a rel="prev" href={boardHref(basePath, board.page - 1, q)} className={buttonClass('secondary', 'md')}>{t.prev}</a> : <span />}
          <span className="text-muted">{fill(t.pageOf, { page: board.page, pages: board.pages })}</span>
          {board.page < board.pages ? <a rel="next" href={boardHref(basePath, board.page + 1, q)} className={buttonClass('secondary', 'md')}>{t.next}</a> : <span />}
        </nav>
      ) : null}
    </div>
  );
}
