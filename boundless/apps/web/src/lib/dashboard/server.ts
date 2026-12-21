import { cache } from 'react';
import { notFound, redirect } from 'next/navigation';
import { authorizeGuild } from '../api/handlers';
import { getPageSession } from '../auth/server';
import { getDict, type Dict, type Locale } from '../i18n';
import { localeFrom } from '../page';
import { pagePath } from '../site';
import type { AccessView } from '../botApi';
import { parseGuildSettings, type GuildSettings } from './config';

export interface GuildPageData {
  locale: Locale; t: Dict; guildId: string; base: string; csrf: string; userId: string; access: AccessView;
  /** The server as Discord listed it for this person (name and icon hash), or null if the list no longer has it. */
  guild: { name: string; icon: string | null } | null;
  /** null when the bot could not be reached or answered something unexpected. */
  settings: GuildSettings | null;
  deps: NonNullable<Awaited<ReturnType<typeof getPageSession>>>['deps'];
}

/** One gate for every dashboard page: signed in, allowed to manage this server (checked live), settings loaded. Cached per request. */
export const loadGuildPage = cache(async (lang: string, guildId: string): Promise<GuildPageData> => {
  const locale = await localeFrom(Promise.resolve({ lang }));
  const base = pagePath(locale, `dashboard/${guildId}`);
  const s = await getPageSession();
  if (!s) return redirect(`/api/auth/login?returnTo=${encodeURIComponent(base)}`);
  const gate = await authorizeGuild(s.deps, s.session, guildId);
  if (!gate.ok) {
    if (gate.status === 404) return notFound(); // a stranger cannot tell "no such server" from "not yours"
    throw new Error('bot_unavailable'); // shown by the dashboard error page with a retry button
  }
  const cfg = await s.deps.bot.config(guildId);
  return { locale, t: getDict(locale), guildId, base, csrf: s.session.csrf, userId: s.session.userId, access: gate.access, guild: ((x) => (x ? { name: x.name, icon: x.icon } : null))(s.session.guilds.find((g) => g.id === guildId)), settings: cfg.ok ? parseGuildSettings(cfg.data) : null, deps: s.deps };
});
