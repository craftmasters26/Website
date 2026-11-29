import { PERMISSION_BITS } from '@boundless/shared';
import { addToDiscordUrl } from '../site';
import type { GuildSummary } from './session';

export const SNOWFLAKE = /^\d{17,20}$/;

/** Owner, Administrator or Manage Server in the Discord list. This only decides what the site lists. The bot re-checks live permissions. */
export function canManageGuild(g: Pick<GuildSummary, 'owner' | 'permissions'>): boolean {
  if (g.owner) return true;
  try { return (BigInt(g.permissions) & (PERMISSION_BITS.administrator | PERMISSION_BITS.manageGuild)) !== 0n; } catch { return false; }
}

export function guildIconUrl(id: string, icon: string | null): string | null {
  return icon && SNOWFLAKE.test(id) && /^(a_)?[a-f0-9]{32}$/.test(icon) ? `https://cdn.discordapp.com/icons/${id}/${icon}.png?size=128` : null;
}

export interface GuildView { id: string; name: string; iconUrl: string | null; owner: boolean }
export interface GuildLists { manageable: GuildView[]; invitable: Array<GuildView & { inviteUrl: string }> }

/** Where the invite for one specific server points. */
export function inviteUrlForGuild(guildId: string): string {
  const base = addToDiscordUrl();
  if (!base.startsWith('https://discord.com/')) return base;
  const u = new URL(base);
  u.searchParams.set('guild_id', guildId);
  u.searchParams.set('disable_guild_select', 'true');
  return u.toString();
}

/** Servers the person manages, split into those with Boundless installed (manage) and those without (invite). */
export function splitGuilds(guilds: readonly GuildSummary[], installed: ReadonlySet<string>): GuildLists {
  const manageable: GuildView[] = [];
  const invitable: GuildLists['invitable'] = [];
  for (const g of guilds) {
    if (!canManageGuild(g)) continue;
    const view: GuildView = { id: g.id, name: g.name, iconUrl: guildIconUrl(g.id, g.icon), owner: g.owner };
    if (installed.has(g.id)) manageable.push(view);
    else invitable.push({ ...view, inviteUrl: inviteUrlForGuild(g.id) });
  }
  const byName = (a: GuildView, b: GuildView) => a.name.localeCompare(b.name);
  return { manageable: manageable.sort(byName), invitable: invitable.sort(byName) };
}
