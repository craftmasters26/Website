/**
 * Event log (Phase 5 item 2): 13 categories, each routable to its own channel, each entry showing the actor.
 * Pure data and helpers only (no zod, no discord.js), so the bot, the workers and the dashboard share them.
 *
 * Privacy: the log never stores message text. Text in an entry comes from the gateway's short-lived message
 * cache at the moment of the event, goes to the log channel, and is not kept anywhere by Boundless.
 */
export const LOG_CATEGORIES = [
  'messages', 'members', 'roles', 'channels', 'voice', 'invites', 'bans', 'webhooks', 'emojis', 'server', 'bots', 'config', 'automod',
  'reports', 'appeals', 'antinuke', 'verification', 'joingate', 'joinraid', 'panic', 'modcommands',
] as const;
export type LogCategory = (typeof LOG_CATEGORIES)[number];

/**
 * The "log types": modules that write their own entries (AutoMod, anti-nuke, reports...). Each has an on/off switch and its
 * own channel, but no per-event switches. Every other category is a group of gateway/audit-log events (`LOG_EVENT_CATEGORIES`),
 * and each event in it can be switched on or off by itself.
 */
export const LOG_TYPE_CATEGORIES = ['reports', 'appeals', 'automod', 'antinuke', 'verification', 'joingate', 'joinraid', 'panic', 'modcommands'] as const satisfies readonly LogCategory[];
export type LogTypeCategory = (typeof LOG_TYPE_CATEGORIES)[number];
export const LOG_EVENT_CATEGORIES = LOG_CATEGORIES.filter((c): c is Exclude<LogCategory, LogTypeCategory> => !(LOG_TYPE_CATEGORIES as readonly string[]).includes(c));
export type LogEventCategory = (typeof LOG_EVENT_CATEGORIES)[number];

export function isLogTypeCategory(category: LogCategory): category is LogTypeCategory {
  return (LOG_TYPE_CATEGORIES as readonly string[]).includes(category);
}

/** Every kind of entry and the category it belongs to. The key is also the i18n suffix: `log.event.<kind>`. */
export const LOG_EVENT_CATEGORY = {
  'message.delete': 'messages',
  'message.edit': 'messages',
  'message.bulkDelete': 'messages',
  'message.pin': 'messages',
  'message.unpin': 'messages',
  'member.join': 'members',
  'member.leave': 'members',
  'member.kick': 'members',
  'member.nickname': 'members',
  'member.timeout': 'members',
  'member.roles': 'members',
  'member.update': 'members',
  'member.prune': 'members',
  'role.create': 'roles',
  'role.delete': 'roles',
  'role.update': 'roles',
  'channel.create': 'channels',
  'channel.delete': 'channels',
  'channel.update': 'channels',
  'channel.overwriteCreate': 'channels',
  'channel.overwriteUpdate': 'channels',
  'channel.overwriteDelete': 'channels',
  'thread.create': 'channels',
  'thread.update': 'channels',
  'thread.delete': 'channels',
  'voice.join': 'voice',
  'voice.leave': 'voice',
  'voice.move': 'voice',
  'voice.mute': 'voice',
  'voice.disconnect': 'voice',
  'invite.create': 'invites',
  'invite.update': 'invites',
  'invite.delete': 'invites',
  'ban.add': 'bans',
  'ban.remove': 'bans',
  'webhook.create': 'webhooks',
  'webhook.update': 'webhooks',
  'webhook.delete': 'webhooks',
  'emoji.create': 'emojis',
  'emoji.delete': 'emojis',
  'emoji.update': 'emojis',
  'sticker.create': 'emojis',
  'sticker.delete': 'emojis',
  'sticker.update': 'emojis',
  'server.update': 'server',
  'event.create': 'server',
  'event.update': 'server',
  'event.delete': 'server',
  'bot.add': 'bots',
  'config.change': 'config',
  /** AutoMod writes its own embeds (with the rule that fired); this kind exists for routing and for `/logs test`. */
  'automod.action': 'automod',
  /** The other log types also write their own embeds; these kinds exist so `/logs test` can post a sample to each channel. */
  'report.create': 'reports',
  'appeal.create': 'appeals',
  'antinuke.action': 'antinuke',
  'verification.result': 'verification',
  'joingate.block': 'joingate',
  'joinraid.alert': 'joinraid',
  'panic.alert': 'panic',
  'modcommand.action': 'modcommands',
} as const satisfies Record<string, LogCategory>;
export type LogEventKind = keyof typeof LOG_EVENT_CATEGORY;

export const LOG_EVENT_KINDS = Object.keys(LOG_EVENT_CATEGORY) as [LogEventKind, ...LogEventKind[]];

/** The kinds that have a switch of their own (everything except the entries the log types write themselves). */
export const LOG_SWITCHABLE_KINDS = LOG_EVENT_KINDS.filter((k) => !isLogTypeCategory(LOG_EVENT_CATEGORY[k]));

/** Where each switchable kind sits, in the order dashboards list them. */
export function kindsOfCategory(category: LogCategory): LogEventKind[] {
  return LOG_EVENT_KINDS.filter((k) => LOG_EVENT_CATEGORY[k] === category);
}

export function categoryOf(kind: LogEventKind): LogCategory {
  return LOG_EVENT_CATEGORY[kind];
}

export function isLogCategory(value: string): value is LogCategory {
  return (LOG_CATEGORIES as readonly string[]).includes(value);
}

/** The kind `/logs test` shows for a category. */
export function sampleKindOf(category: LogCategory): LogEventKind {
  return LOG_EVENT_KINDS.find((k) => LOG_EVENT_CATEGORY[k] === category) ?? 'automod.action';
}

/** Discord audit log action types (numbers from the API). Kept here so pure code needs no discord.js import. */
export const AUDIT_TYPES = {
  guildUpdate: 1,
  channelCreate: 10,
  channelDelete: 12,
  channelUpdate: 11,
  channelOverwriteCreate: 13,
  channelOverwriteUpdate: 14,
  channelOverwriteDelete: 15,
  memberKick: 20,
  memberPrune: 21,
  memberMove: 26,
  memberDisconnect: 27,
  memberBanAdd: 22,
  memberBanRemove: 23,
  memberUpdate: 24,
  memberRoleUpdate: 25,
  botAdd: 28,
  roleCreate: 30,
  roleUpdate: 31,
  roleDelete: 32,
  inviteCreate: 40,
  inviteUpdate: 41,
  inviteDelete: 42,
  webhookCreate: 50,
  webhookUpdate: 51,
  webhookDelete: 52,
  emojiCreate: 60,
  emojiUpdate: 61,
  emojiDelete: 62,
  messageDelete: 72,
  messageBulkDelete: 73,
  messagePin: 74,
  messageUnpin: 75,
  stickerCreate: 90,
  stickerUpdate: 91,
  stickerDelete: 92,
  scheduledEventCreate: 100,
  scheduledEventUpdate: 101,
  scheduledEventDelete: 102,
  threadCreate: 110,
  threadUpdate: 111,
  threadDelete: 112,
} as const;

export const LOG_LIMITS = {
  ignoredChannelsMax: 50,
  ignoredRolesMax: 25,
  /** Discord shows at most 10 embeds per message. Entries for one channel are grouped into one message. */
  batchEmbedsMax: 10,
  /** Together an embed group must stay under Discord's 6000-character total. */
  batchCharsMax: 5500,
  batchWindowMs: 2000,
  /** Entries waiting for one channel. Above this the oldest are dropped (and counted), so memory stays bounded. */
  pendingPerChannelMax: 100,
  pendingChannelsMax: 5000,
  /** After Discord says the channel is gone or off limits, stop sending there for this long. */
  blockedChannelMs: 60_000,
  contentMax: 1000,
  auditMaxAgeMs: 12_000,
  auditRetryMs: 1200,
  auditNoAccessMs: 10 * 60_000,
} as const;

export interface LogRoute {
  enabled: boolean;
  /** `null` means "the server's main log channel". */
  channelId: string | null;
}

export interface LoggingSettings {
  categories: Record<LogCategory, LogRoute>;
  /** One switch per event. A kind that is missing is on (so new kinds start working without anyone visiting the page). */
  events: Partial<Record<LogEventKind, boolean>>;
  ignoredChannelIds: string[];
  ignoredRoleIds: string[];
  /** Skip entries whose subject is a bot account. */
  ignoreBots: boolean;
}

export const DEFAULT_LOGGING_SETTINGS: LoggingSettings = {
  categories: Object.fromEntries(LOG_CATEGORIES.map((c) => [c, { enabled: true, channelId: null }])) as Record<LogCategory, LogRoute>,
  events: {},
  ignoredChannelIds: [],
  ignoredRoleIds: [],
  ignoreBots: false,
};

const SNOWFLAKE = /^\d{17,20}$/;

/** Reads stored settings the way the zod schema would, but never throws: bad or missing parts become defaults. */
export function normalizeLoggingSettings(raw: unknown): LoggingSettings {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const cats = (src.categories && typeof src.categories === 'object' ? src.categories : {}) as Record<string, unknown>;
  const categories = {} as Record<LogCategory, LogRoute>;
  for (const c of LOG_CATEGORIES) {
    const r = (cats[c] && typeof cats[c] === 'object' ? cats[c] : {}) as Record<string, unknown>;
    categories[c] = { enabled: typeof r.enabled === 'boolean' ? r.enabled : true, channelId: typeof r.channelId === 'string' && SNOWFLAKE.test(r.channelId) ? r.channelId : null };
  }
  const rawEvents = (src.events && typeof src.events === 'object' ? src.events : {}) as Record<string, unknown>;
  const events: Partial<Record<LogEventKind, boolean>> = {};
  for (const k of LOG_EVENT_KINDS) if (typeof rawEvents[k] === 'boolean') events[k] = rawEvents[k] as boolean;
  const ids = (v: unknown, max: number): string[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && SNOWFLAKE.test(x)))].slice(0, max) : []);
  return {
    categories,
    events,
    ignoredChannelIds: ids(src.ignoredChannelIds, LOG_LIMITS.ignoredChannelsMax),
    ignoredRoleIds: ids(src.ignoredRoleIds, LOG_LIMITS.ignoredRolesMax),
    ignoreBots: src.ignoreBots === true,
  };
}

/** Is this one kind switched on? (The category switch is checked separately by `resolveRoute`.) */
export function isEventEnabled(settings: Pick<LoggingSettings, 'events'>, kind: LogEventKind): boolean {
  return settings.events[kind] !== false;
}

export interface ResolvedRoute {
  enabled: boolean;
  channelId: string | null;
  source: 'category' | 'core' | 'none';
}

/** Where one category goes: its own channel, else the server's main log channel, else nowhere. */
export function resolveRoute(settings: LoggingSettings, category: LogCategory, coreChannelId: string | null): ResolvedRoute {
  const route = settings.categories[category];
  if (!route.enabled) return { enabled: false, channelId: null, source: 'none' };
  if (route.channelId) return { enabled: true, channelId: route.channelId, source: 'category' };
  if (coreChannelId) return { enabled: true, channelId: coreChannelId, source: 'core' };
  return { enabled: true, channelId: null, source: 'none' };
}

export interface SkipFacts {
  channelId?: string | null;
  parentChannelId?: string | null;
  subjectIsBot?: boolean;
  subjectRoleIds?: readonly string[];
}

/** True when the ignore lists say this entry should not be logged. A thread follows its parent channel. */
export function shouldSkip(settings: LoggingSettings, facts: SkipFacts): boolean {
  if (facts.channelId && settings.ignoredChannelIds.includes(facts.channelId)) return true;
  if (facts.parentChannelId && settings.ignoredChannelIds.includes(facts.parentChannelId)) return true;
  if (settings.ignoreBots && facts.subjectIsBot === true) return true;
  if (facts.subjectRoleIds?.some((r) => settings.ignoredRoleIds.includes(r))) return true;
  return false;
}

/** Which ids were added and removed. Order of the inputs does not matter. */
export function diffIds(before: readonly string[], after: readonly string[]): { added: string[]; removed: string[] } {
  const b = new Set(before);
  const a = new Set(after);
  return { added: [...a].filter((x) => !b.has(x)), removed: [...b].filter((x) => !a.has(x)) };
}

/** Names of permission bits that were switched on and off. `flags` maps a permission name to its bit. */
export function diffPermissionBits(before: string | bigint, after: string | bigint, flags: Record<string, bigint>): { added: string[]; removed: string[] } {
  const b = BigInt(before);
  const a = BigInt(after);
  const added: string[] = [];
  const removed: string[] = [];
  for (const [name, bit] of Object.entries(flags)) {
    const was = (b & bit) === bit;
    const is = (a & bit) === bit;
    if (!was && is) added.push(name);
    if (was && !is) removed.push(name);
  }
  return { added, removed };
}

export interface FieldChange {
  field: string;
  before: string | null;
  after: string | null;
}

/** Compares named values and returns only the ones that changed. Values are compared as text. */
export function diffFields(before: Record<string, string | number | boolean | null | undefined>, after: Record<string, string | number | boolean | null | undefined>): FieldChange[] {
  const out: FieldChange[] = [];
  for (const key of Object.keys(after)) {
    const b = before[key] ?? null;
    const a = after[key] ?? null;
    if (String(b) !== String(a)) out.push({ field: key, before: b === null ? null : String(b), after: a === null ? null : String(a) });
  }
  return out;
}

/** The log category a moderation action is routed to when the server set no moderation log channel of its own. */
export function moderationCategory(type: string): LogCategory {
  if (type === 'ban' || type === 'unban' || type === 'tempban' || type === 'softban') return 'bans';
  if (type === 'purge' || type === 'slowmode' || type === 'lock' || type === 'unlock') return 'channels';
  return 'members';
}

/** Results of moderator commands have a log type of their own. It is tried first; `moderationCategory` stays the fallback. */
export const MODERATION_COMMANDS_CATEGORY = 'modcommands' as const satisfies LogCategory;
