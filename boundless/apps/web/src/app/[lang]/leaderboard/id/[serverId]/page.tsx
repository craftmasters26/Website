import { LeaderboardRoute, leaderboardMetadata, type SearchParams } from '@/components/leaderboard/route';
import { targetFromId } from '@/lib/leaderboardData';
import { localeFrom } from '@/lib/page';
import { pagePath } from '@/lib/site';

type Props = { params: Promise<{ lang: string; serverId: string }>; searchParams: Promise<SearchParams> };

export async function generateMetadata({ params, searchParams }: Props) {
  const { serverId } = await params;
  return leaderboardMetadata({ locale: await localeFrom(params), target: targetFromId(serverId), slugForUrl: `id/${serverId.replace(/\D/g, '').slice(0, 20)}`, searchParams: await searchParams });
}

export default async function Page({ params, searchParams }: Props) {
  const { serverId } = await params;
  const locale = await localeFrom(params);
  return <LeaderboardRoute locale={locale} target={targetFromId(serverId)} basePath={pagePath(locale, `leaderboard/id/${serverId.replace(/\D/g, '').slice(0, 20)}`)} searchParams={await searchParams} />;
}
