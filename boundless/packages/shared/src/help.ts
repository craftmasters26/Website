/**
 * `/help` (Phase 10 item 4): which command belongs to which help category. Pure data, so a test can check that every command file is listed
 * and the dashboard's command reference can reuse it.
 */
export const HELP_CATEGORIES = ['general', 'protection', 'management', 'utilities', 'social', 'engagement'] as const;
export type HelpCategory = (typeof HELP_CATEGORIES)[number];

const list = (category: HelpCategory, names: string[]): Array<[string, HelpCategory]> => names.map((n) => [n, category]);

/** Slash command name -> help category. A command missing here falls into `general` (a test keeps this list complete). */
export const COMMAND_CATEGORY: Readonly<Record<string, HelpCategory>> = Object.fromEntries([
  ...list('general', ['help', 'ping', 'status', 'about', 'language', 'config', 'autoconfig', 'diagnostic', 'prefix', 'personalize']),
  ...list('protection', ['antinuke', 'backup', 'raid', 'lockdown', 'unlock', 'bots', 'verification', 'staffguard', 'automod', 'logs', 'network', 'appeal']),
  ...list('management', ['ban', 'kick', 'warn', 'timeout', 'softban', 'tempban', 'unban', 'purge', 'slowmode', 'lockchannel', 'unlockchannel', 'nickname', 'case', 'history', 'notes', 'automation', 'customcommand', 'reactionroles', 'ticket', 'ticketpanel', 'welcome', 'invites']),
  ...list('utilities', ['poll', 'embed', 'search', 'searchsettings', 'counters', 'socialcounters', 'tempchannels', 'voice', 'timedmessage']),
  ...list('social', ['alerts']),
  ...list('engagement', ['achievements', 'achievementsadmin', 'birthday', 'economy', 'economy-admin', 'shop', 'shop-admin', 'giveaway', 'starboard', 'suggest', 'suggestion', 'rank', 'leaderboard', 'leaderboard-settings', 'privacy', 'xp']),
]);

export function helpCategoryOf(commandName: string): HelpCategory {
  return COMMAND_CATEGORY[commandName] ?? 'general';
}

export function isHelpCategory(value: string): value is HelpCategory {
  return (HELP_CATEGORIES as readonly string[]).includes(value);
}

/** The minimum a command needs to appear in `/help`: its name, description and (flattened) subcommand names. */
export interface HelpCommand {
  name: string;
  description: string;
  /** `["create", "list"]` for `/backup create` and `/backup list`. Empty when there are none. */
  subcommands: string[];
}

/** Groups commands by category, each group sorted by name. Categories without commands are kept (empty) so the menu is stable. */
export function groupHelpCommands(commands: readonly HelpCommand[]): Record<HelpCategory, HelpCommand[]> {
  const out = Object.fromEntries(HELP_CATEGORIES.map((c) => [c, [] as HelpCommand[]])) as Record<HelpCategory, HelpCommand[]>;
  for (const c of commands) out[helpCategoryOf(c.name)].push(c);
  for (const c of HELP_CATEGORIES) out[c].sort((a, b) => a.name.localeCompare(b.name));
  return out;
}

/** Subcommand and subcommand-group names from a command's JSON body (option types 1 and 2). Groups expand to `group sub`. */
export function flattenSubcommands(options: ReadonlyArray<{ name: string; type: number; options?: ReadonlyArray<{ name: string; type: number }> }> | undefined): string[] {
  const out: string[] = [];
  for (const o of options ?? []) {
    if (o.type === 1) out.push(o.name);
    else if (o.type === 2) for (const sub of o.options ?? []) if (sub.type === 1) out.push(`${o.name} ${sub.name}`);
  }
  return out;
}
