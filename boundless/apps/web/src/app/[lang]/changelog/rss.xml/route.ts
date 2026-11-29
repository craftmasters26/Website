import { getDict, isLocale } from '@/lib/i18n';
import { buildRss } from '@/lib/rss';
import { SITE_URL, pagePath } from '@/lib/site';

export const revalidate = 3600;

/** The changelog as an RSS feed, one per language: /en/changelog/rss.xml */
export async function GET(_req: Request, ctx: { params: Promise<{ lang: string }> }): Promise<Response> {
  const { lang } = await ctx.params;
  if (!isLocale(lang)) return new Response('Not found', { status: 404 });
  const t = getDict(lang);
  const page = `${SITE_URL}${pagePath(lang, 'changelog')}`;
  const xml = buildRss(
    { title: `${t.meta.siteName}: ${t.pages.changelog.title}`, description: t.pages.changelog.intro, link: page, self: `${page}/rss.xml`, language: lang },
    t.pages.changelog.entries.map((e) => ({ guid: `${SITE_URL}${pagePath(lang, 'changelog')}/${e.version}`, title: `${e.version}: ${e.title}`, link: page, date: e.date, description: e.items.map((i) => `- ${i}`).join('\n') })),
  );
  return new Response(xml, { headers: { 'content-type': 'application/rss+xml; charset=utf-8', 'cache-control': 'public, max-age=900, s-maxage=3600', 'x-content-type-options': 'nosniff' } });
}
