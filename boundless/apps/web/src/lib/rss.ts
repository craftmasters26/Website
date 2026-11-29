export interface FeedItem { guid: string; title: string; link: string; date: string; description: string }
export interface FeedMeta { title: string; description: string; link: string; self: string; language: string }

/** Escapes text for XML and drops characters XML cannot hold at all. */
export function xmlEscape(s: string): string {
  return s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c] as string);
}

const rfc822 = (isoDate: string): string => new Date(`${isoDate}T00:00:00Z`).toUTCString();

/** RSS 2.0, newest first. Dates are the changelog's own calendar dates (UTC midnight). */
export function buildRss(meta: FeedMeta, items: readonly FeedItem[]): string {
  const sorted = [...items].sort((a, b) => b.date.localeCompare(a.date));
  const newest = sorted[0];
  const body = sorted.map((i) => `    <item>\n      <title>${xmlEscape(i.title)}</title>\n      <link>${xmlEscape(i.link)}</link>\n      <guid isPermaLink="false">${xmlEscape(i.guid)}</guid>\n      <pubDate>${rfc822(i.date)}</pubDate>\n      <description>${xmlEscape(i.description)}</description>\n    </item>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">\n  <channel>\n    <title>${xmlEscape(meta.title)}</title>\n    <link>${xmlEscape(meta.link)}</link>\n    <description>${xmlEscape(meta.description)}</description>\n    <language>${xmlEscape(meta.language)}</language>\n${newest ? `    <lastBuildDate>${rfc822(newest.date)}</lastBuildDate>\n` : ''}    <atom:link href="${xmlEscape(meta.self)}" rel="self" type="application/rss+xml"/>\n${body}\n  </channel>\n</rss>\n`;
}
