import { LeaderboardRoute, leaderboardMetadata, type SearchParams } from '@/components/leaderboard/route';
import { targetFromSlug } from '@/lib/leaderboardData';
import { localeFrom } from '@/lib/page';
import { pagePath } from '@/lib/site';

type Props = { params: Promise<{ lang: string; slug: string }>; searchParams: Promise<SearchParams> };

export async function generateMetadata({ params, searchParams }: Props) {
  const { slug } = await params;
  return leaderboardMetadata({ locale: await localeFrom(params), target: targetFromSlug(slug), slugForUrl: slug.toLowerCase().slice(0, 40), searchParams: await searchParams });
}

export default async function Page({ params, searchParams }: Props) {
  const { slug } = await params;
  const locale = await localeFrom(params);
  return <LeaderboardRoute locale={locale} target={targetFromSlug(slug)} basePath={pagePath(locale, `leaderboard/${encodeURIComponent(slug.toLowerCase().slice(0, 40))}`)} searchParams={await searchParams} />;
}
