/**
 * Module registry. Every feature is a module with an on/off toggle, a zod config schema (see config.ts),
 * fair-use limits (limits.ts), i18n strings and tests.
 *
 * `intents` are discord.js GatewayIntentBits names. `docs/intents.md` is generated from this list.
 * Privileged intents (must be enabled in the Developer Portal): GuildMembers, GuildPresences, MessageContent.
 */
export type IntentName =
  | 'Guilds'
  | 'GuildMembers'
  | 'GuildModeration'
  | 'GuildExpressions'
  | 'GuildIntegrations'
  | 'GuildWebhooks'
  | 'GuildInvites'
  | 'GuildVoiceStates'
  | 'GuildPresences'
  | 'GuildMessages'
  | 'GuildMessageReactions'
  | 'MessageContent';

export const PRIVILEGED_INTENTS: readonly IntentName[] = ['GuildMembers', 'GuildPresences', 'MessageContent'];

export type ModuleCategory =
  | 'protection'
  | 'management'
  | 'utilities'
  | 'social'
  | 'engagement'
  | 'platform';

export interface ModuleDefinition {
  id: string;
  category: ModuleCategory;
  /** Protected modules can only be changed by the owner or a security role. */
  protected: boolean;
  defaultEnabled: boolean;
  intents: readonly IntentName[];
}

const m = (
  id: string,
  category: ModuleCategory,
  intents: readonly IntentName[],
  opts: { protected?: boolean; defaultEnabled?: boolean } = {},
): ModuleDefinition => ({
  id,
  category,
  intents,
  protected: opts.protected ?? false,
  defaultEnabled: opts.defaultEnabled ?? false,
});

export const MODULES: readonly ModuleDefinition[] = [
  // Protection
  m('antinuke', 'protection', ['Guilds', 'GuildMembers', 'GuildModeration', 'GuildExpressions', 'GuildWebhooks'], { protected: true }),
  m('antiraid', 'protection', ['Guilds', 'GuildMembers', 'GuildInvites'], { protected: true }),
  m('antispam', 'protection', ['Guilds', 'GuildMessages', 'MessageContent'], { protected: true }),
  m('antiwebhook', 'protection', ['Guilds', 'GuildWebhooks'], { protected: true }),
  m('botquarantine', 'protection', ['Guilds', 'GuildMembers'], { protected: true }),
  m('verification', 'protection', ['Guilds', 'GuildMembers']),
  m('staffguard', 'protection', ['Guilds', 'GuildMembers']),
  m('antiimpersonation', 'protection', ['Guilds', 'GuildMembers']),
  m('automod', 'protection', ['Guilds', 'GuildMessages', 'MessageContent', 'GuildMembers']),
  m('backups', 'protection', ['Guilds', 'GuildMessages', 'MessageContent']),
  m('logging', 'protection', ['Guilds', 'GuildMembers', 'GuildModeration', 'GuildMessages', 'GuildVoiceStates', 'GuildInvites', 'GuildWebhooks', 'GuildExpressions', 'MessageContent']),
  m('network', 'protection', ['Guilds', 'GuildModeration']),
  // Server management
  m('moderation', 'management', ['Guilds', 'GuildMembers', 'GuildModeration', 'GuildMessages'], { defaultEnabled: true }),
  m('automations', 'management', ['Guilds', 'GuildMembers', 'GuildMessages', 'GuildMessageReactions', 'MessageContent']),
  m('customcommands', 'management', ['Guilds', 'GuildMessages', 'MessageContent']),
  m('reactionroles', 'management', ['Guilds', 'GuildMessageReactions']),
  m('tickets', 'management', ['Guilds', 'GuildMessages', 'MessageContent']),
  m('welcome', 'management', ['Guilds', 'GuildMembers']),
  m('invitetracker', 'management', ['Guilds', 'GuildMembers', 'GuildInvites']),
  // Utilities
  m('polls', 'utilities', ['Guilds']),
  m('embeds', 'utilities', ['Guilds']),
  m('search', 'utilities', ['Guilds']),
  m('statscounters', 'utilities', ['Guilds', 'GuildMembers', 'GuildPresences']),
  m('socialcounters', 'utilities', ['Guilds']),
  m('tempchannels', 'utilities', ['Guilds', 'GuildVoiceStates']),
  m('timedmessages', 'utilities', ['Guilds']),
  m('serverstats', 'utilities', ['Guilds', 'GuildMessages', 'GuildVoiceStates', 'MessageContent']),
  // Social alerts (run in the workers service; the bot only posts)
  m('socialalerts', 'social', ['Guilds']),
  // Engagement and fun
  m('birthdays', 'engagement', ['Guilds', 'GuildMembers']),
  m('economy', 'engagement', ['Guilds']),
  m('giveaways', 'engagement', ['Guilds', 'GuildMembers', 'GuildMessages', 'MessageContent']),
  m('achievements', 'engagement', ['Guilds', 'GuildMessages']),
  m('starboard', 'engagement', ['Guilds', 'GuildMessages', 'GuildMessageReactions', 'MessageContent']),
  m('suggestions', 'engagement', ['Guilds']),
  m('xp', 'engagement', ['Guilds', 'GuildMessages', 'GuildMessageReactions', 'GuildVoiceStates', 'MessageContent']),
  m('leaderboard', 'engagement', ['Guilds']),
  // Platform (core features that still follow the module contract)
  m('personalizer', 'platform', ['Guilds'], { defaultEnabled: true }),
  m('prefix', 'platform', ['Guilds', 'GuildMessages', 'MessageContent'], { defaultEnabled: true }),
  m('autoconfig', 'platform', ['Guilds'], { defaultEnabled: true }),
];

const byId = new Map(MODULES.map((x) => [x.id, x]));

export function getModule(id: string): ModuleDefinition | undefined {
  return byId.get(id);
}

export function isProtectedModule(id: string): boolean {
  return byId.get(id)?.protected ?? false;
}

/** Union of every module's intents: the gateway needs them all because any module can be enabled per guild. */
export function requiredIntents(): IntentName[] {
  const set = new Set<IntentName>();
  for (const mod of MODULES) for (const i of mod.intents) set.add(i);
  return [...set].sort();
}
