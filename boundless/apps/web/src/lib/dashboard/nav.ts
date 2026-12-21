import type { Locale } from '../i18n/config';
import type { Dict } from '../i18n';
import { EXTRA_PAGES, PAGES, SECTIONS, pickTitle, searchPages, type SearchHit } from './registry';

export interface NavItem { href: string; label: string; /** Key into the dashboard icon map (the page id). */ icon?: string }
export interface NavGroup { title: string; items: NavItem[] }

/** The sidebar: Overview, one group per section (Protection ... Engagement and fun), then Logs, Sanctions, Staff and Settings. */
export function buildGroups(base: string, locale: Locale, t: Dict['dash']): NavGroup[] {
  const groups: NavGroup[] = [{ title: t.title, items: [{ href: base, label: t.overview, icon: 'overview' }] }];
  for (const s of SECTIONS) {
    groups.push({ title: pickTitle(s.title, locale), items: PAGES.filter((p) => p.section === s.id).map((p) => ({ href: p.id === 'leaderboard' ? `${base}/leaderboard` : `${base}/m/${p.id}`, label: pickTitle(p.title, locale), icon: p.id })) });
  }
  const label: Record<(typeof EXTRA_PAGES)[number], string> = { logs: t.logs, sanctions: t.sanctions, staff: t.staff, settings: t.settings };
  groups.push({ title: t.settings, items: EXTRA_PAGES.map((id) => ({ href: `${base}/${id}`, label: label[id], icon: id })) });
  return groups;
}

/** Everything the search box can jump to. */
export function buildHits(base: string, locale: Locale, t: Dict['dash']): SearchHit[] {
  const extras = [{ href: base, label: t.overview }, ...EXTRA_PAGES.map((id) => ({ href: `${base}/${id}`, label: ({ logs: t.logs, sanctions: t.sanctions, staff: t.staff, settings: t.settings })[id] }))].map((x) => ({ ...x, section: t.title }));
  return [...extras, ...searchPages('', locale, base)];
}
