import type { ReactNode } from 'react';
import { DashboardShell } from '@/components/dashboard/DashboardShell';
import { guildIconUrl } from '@/lib/auth/guilds';
import { BOT_NAME, pagePath } from '@/lib/site';
import { buildGroups, buildHits } from '@/lib/dashboard/nav';
import { loadGuildPage } from '@/lib/dashboard/server';

export const metadata = { robots: { index: false, follow: false } };

export default async function GuildLayout({ children, params }: { children: ReactNode; params: Promise<{ lang: string; guildId: string }> }) {
  const { lang, guildId } = await params;
  const g = await loadGuildPage(lang, guildId);
  const d = g.t.dash;
  return (
    <DashboardShell groups={buildGroups(g.base, g.locale, d)} hits={buildHits(g.base, g.locale, d)} backHref={pagePath(g.locale, 'dashboard')} brandName={BOT_NAME}
      guild={g.guild ? { name: g.guild.name, iconUrl: guildIconUrl(g.guildId, g.guild.icon) } : null}
      labels={{ nav: d.navLabel, search: d.search, searchEmpty: d.searchEmpty, menu: d.menu, close: g.t.ui.close, dismiss: g.t.ui.dismiss, back: d.back, skip: g.t.nav.skip }}>
      {children}
    </DashboardShell>
  );
}
