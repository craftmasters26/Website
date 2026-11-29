import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ErrorState } from '@/components/ui/primitives';
import { createHttpBotApi } from '@/lib/botApi';
import { fill, getDict, type Locale } from '@/lib/i18n';
import { loadPublicBoard, type LbTarget } from '@/lib/leaderboardData';
import { buildMetadata } from '@/lib/seo';
import { publicPageAllowed } from '@/lib/publicLimit';
import { LeaderboardView } from './LeaderboardView';

const bot = createHttpBotApi();
export type SearchParams = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined): string | undefined => (typeof v === 'string' ? v : undefined);

/** Shared by `/leaderboard/{slug}` and `/leaderboard/id/{serverId}`. A hidden or missing board is a plain 404, so nobody can tell the two apart. */
export async function LeaderboardRoute({ locale, target, basePath, searchParams }: { locale: Locale; target: LbTarget | null; basePath: string; searchParams: SearchParams }) {
  const t = getDict(locale).leaderboard;
  if (!target) notFound();
  if (!(await publicPageAllowed())) return <div className="mx-auto max-w-page px-5 py-16"><ErrorState title={t.limitedTitle} body={t.limitedBody} /></div>;
  const r = await loadPublicBoard(bot, target, one(searchParams.page), one(searchParams.q));
  if (r.status === 'hidden') notFound();
  if (r.status === 'unavailable') return <div className="mx-auto max-w-page px-5 py-16"><ErrorState title={t.unavailableTitle} body={t.unavailableBody} /></div>;
  return <LeaderboardView board={r.board} q={r.q} t={t} basePath={basePath} locale={locale} />;
}

export async function leaderboardMetadata({ locale, target, slugForUrl, searchParams }: { locale: Locale; target: LbTarget | null; slugForUrl: string; searchParams: SearchParams }): Promise<Metadata> {
  const d = getDict(locale);
  const base = { locale, slug: `leaderboard/${slugForUrl}`, siteName: d.meta.siteName };
  if (!target) return buildMetadata({ ...base, title: d.leaderboard.title, description: d.leaderboard.hiddenBody, noindex: true });
  const r = await loadPublicBoard(bot, target, one(searchParams.page), one(searchParams.q));
  if (r.status !== 'ok') return buildMetadata({ ...base, title: d.leaderboard.title, description: d.meta.description, noindex: true });
  const b = r.board;
  const top = b.rows.slice(0, 3).map((m) => m.name ?? fill(d.leaderboard.memberFallback, { id: m.userId.slice(-4) })).join(', ');
  const description = top ? fill(d.leaderboard.metaDescription, { server: b.name, top }) : fill(d.leaderboard.metaDescriptionEmpty, { server: b.name });
  const meta = buildMetadata({ ...base, title: `${b.name} · ${d.leaderboard.title}`, description, noindex: r.q !== '' || r.page > 1 });
  const og = (meta.openGraph ?? {}) as Record<string, unknown>;
  return b.iconUrl ? ({ ...meta, openGraph: { ...og, images: [{ url: b.iconUrl, width: 128, height: 128 }] } } as Metadata) : meta;
}
