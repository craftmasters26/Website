import { z } from 'zod';

/**
 * Part 9D: giveaways. Pure rules only (limits, settings, requirements, the eligibility check, ids and component ids), so the bot,
 * the dashboard (15D) and the ChangeRequest processor (10C) agree. The stored giveaways, entries and winners live in the database
 * (see the bot's `giveaways/store.ts`); the Discord side lives in `giveaways/platform.ts`.
 */
export const GIVEAWAY_LIMITS = {
  prizeMax: 256,
  /** Most winners one draw can pick. The winner message mentions every one of them, so it has to fit in one message. */
  winnersMax: 25,
  durationMinMs: 60_000,
  durationMaxMs: 365 * 86_400_000,
  /** How far ahead a start can be scheduled. */
  startDelayMinMs: 60_000,
  startDelayMaxMs: 60 * 86_400_000,
  levelMax: 1000,
  invitesMax: 100_000,
  daysMax: 3650,
  /** One member may press Enter this often on one giveaway (3 presses per 10 seconds). */
  entryMax: 3,
  entryWindowMs: 10_000,
  /** A draw looks at this many entries at most (each one is a Discord lookup), then settles for fewer winners. */
  drawScanMax: 500,
  drawPage: 50,
  /** How many ended giveaways `/giveaway list` shows besides the open ones. */
  listEnded: 10,
  /** Ended giveaways are deleted with their entries after this long. */
  keepEndedDays: 90,
  /** A giveaway whose start or draw was interrupted is picked up again after this long. */
  repairGraceMs: 60_000,
  // ---- Part 9D+: the full giveaway feature set ----
  /** Creator roles and manager roles of the server. */
  accessRolesMax: 5,
  requiredRolesMax: 10,
  bypassRolesMax: 10,
  blacklistRolesMax: 10,
  extraEntryRolesMax: 10,
  extraEntriesMax: 250,
  messagesMax: 1_000_000_000,
  /** Voice time, in minutes (5 years). */
  voiceMinutesMax: 5 * 365 * 24 * 60,
  votesMax: 10_000,
  participantsMax: 1_000_000,
  boostsMax: 14,
  secretCodeMax: 100,
  hostTextMax: 256,
  createMessageMax: 1000,
  shortMessageMax: 300,
  winnerRolesMax: 10,
  winnerRoleRemoveMinMs: 15 * 60_000,
  winnerRoleRemoveMaxMs: 365 * 86_400_000,
  claimMinMs: 5_000,
  claimMaxMs: 30 * 86_400_000,
  repeatMinMs: 5 * 60_000,
  repeatMaxMs: 100 * 86_400_000,
  threadCloseMinMs: 5 * 60_000,
  threadCloseMaxMs: 100 * 86_400_000,
  formQuestionsMax: 5,
  /** A Discord form holds 5 fields: the captcha and the secret code take two, so the entry form gets 3 questions. */
  entryFormMax: 3,
  formQuestionMax: 45,
  formAnswerMax: 1000,
  urlMax: 512,
  templatesMax: 25,
  templateNameMax: 40,
} as const;

/** Message counter limits (the counter feeds the giveaways' daily / weekly / monthly / total message requirements and the message roles). */
export const MESSAGE_COUNTER_LIMITS = {
  cooldownMinSec: 5,
  cooldownMaxSec: 86_400,
  blacklistChannelsMax: 100,
  blacklistRolesMax: 25,
  minCharsMax: 2000,
  minWordsMax: 500,
  /** A message role is given at a multiple of this many messages. */
  roleStep: 50,
  roleCountsMax: 25,
  rolesPerCountMax: 10,
} as const;

const snowflake = z.string().regex(/^\d{17,20}$/);
const roleList = (max: number) => z.array(snowflake).max(max).default([]);
const text = (max: number) => z.string().trim().min(1).max(max);
const nullableText = (max: number) => text(max).nullable().default(null);
const httpsUrl = z.string().trim().max(GIVEAWAY_LIMITS.urlMax).url().refine((u) => /^https:\/\//i.test(u), 'must start with https://');

/** A unicode emoji or a custom emoji written `<:name:id>` / `<a:name:id>`. */
export const EMOJI_PATTERN = /^(?:<a?:[A-Za-z0-9_]{2,32}:\d{17,20}>|\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}|\p{Emoji_Modifier})*)$/u;
export const DEFAULT_GIVEAWAY_EMOJI = '\u{1F389}';

// ---------- the template ----------

const DurationMs = (min: number, max: number) => z.number().int().min(min).max(max);

/** Everything about a giveaway that is not a requirement: styling, messages, extra entries, winner handling. */
export const GiveawayOptionsSchema = z.object({
  /** Shown as the host. Any text, including mentions. Null: the member who created the giveaway. */
  hostText: nullableText(GIVEAWAY_LIMITS.hostTextMax),
  /** Roles with more entries. */
  extraEntries: z.array(z.object({ roleId: snowflake, entries: z.number().int().min(1).max(GIVEAWAY_LIMITS.extraEntriesMax) })).max(GIVEAWAY_LIMITS.extraEntryRolesMax).default([]),
  /** Add the extra entries of every role the member has instead of using the highest one. */
  stackEntries: z.boolean().default(false),
  /** Start the same giveaway again this long after it ends (a scheduled one: after it starts). Null: no repeat. */
  repeatMs: DurationMs(GIVEAWAY_LIMITS.repeatMinMs, GIVEAWAY_LIMITS.repeatMaxMs).nullable().default(null),
  /** Ends as soon as as many members entered as there are winners. */
  drop: z.boolean().default(false),
  /** Cancelled without winners when fewer enter. */
  minParticipants: z.number().int().min(1).max(GIVEAWAY_LIMITS.participantsMax).nullable().default(null),
  /** Closes as soon as this many entered. */
  maxParticipants: z.number().int().min(1).max(GIVEAWAY_LIMITS.participantsMax).nullable().default(null),
  /** Members type this to enter (not case sensitive). */
  secretCode: nullableText(GIVEAWAY_LIMITS.secretCodeMax),
  /** Questions members answer before they are in (shown to the host with the winners). */
  entryForm: z.array(text(GIVEAWAY_LIMITS.formQuestionMax)).max(GIVEAWAY_LIMITS.entryFormMax).default([]),
  /** A captcha has to be solved to enter. */
  captcha: z.boolean().default(false),
  embed: z
    .object({
      imageUrl: httpsUrl.nullable().default(null),
      thumbnailUrl: httpsUrl.nullable().default(null),
      color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#338ac4'),
      endColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#f04747'),
    })
    .default({}),
  /** On the Enter button. */
  emoji: z.string().regex(EMOJI_PATTERN).default(DEFAULT_GIVEAWAY_EMOJI),
  /** A message under the giveaway message. Mentions in it ping. */
  createMessage: nullableText(GIVEAWAY_LIMITS.createMessageMax),
  winnerDmMessage: nullableText(GIVEAWAY_LIMITS.shortMessageMax),
  winnerRoleIds: roleList(GIVEAWAY_LIMITS.winnerRolesMax),
  /** Take the winner roles away again after this long. Null: they stay. */
  winnerRoleRemoveMs: DurationMs(GIVEAWAY_LIMITS.winnerRoleRemoveMinMs, GIVEAWAY_LIMITS.winnerRoleRemoveMaxMs).nullable().default(null),
  /** Winners have this long to press Claim; the ones who do not are replaced. Null: no claim button. */
  claimMs: DurationMs(GIVEAWAY_LIMITS.claimMinMs, GIVEAWAY_LIMITS.claimMaxMs).nullable().default(null),
  /** Questions winners answer (with Claim time, when they claim). */
  winnerForm: z.array(text(GIVEAWAY_LIMITS.formQuestionMax)).max(GIVEAWAY_LIMITS.formQuestionsMax).default([]),
  winnerThread: z
    .object({
      enabled: z.boolean().default(false),
      type: z.enum(['public', 'private']).default('private'),
      closeMs: DurationMs(GIVEAWAY_LIMITS.threadCloseMinMs, GIVEAWAY_LIMITS.threadCloseMaxMs).nullable().default(null),
      message: nullableText(GIVEAWAY_LIMITS.createMessageMax),
    })
    .default({}),
  entryConfirmMessage: nullableText(GIVEAWAY_LIMITS.shortMessageMax),
  entryDenyMessage: nullableText(GIVEAWAY_LIMITS.shortMessageMax),
  entryRemoveMessage: nullableText(GIVEAWAY_LIMITS.shortMessageMax),
  /** Keep entries even when the member later loses a role or stops meeting a requirement. */
  persistEntries: z.boolean().default(false),
});
export type GiveawayOptions = z.infer<typeof GiveawayOptionsSchema>;
export const DEFAULT_GIVEAWAY_OPTIONS: GiveawayOptions = GiveawayOptionsSchema.parse({});

/** Reads stored options. Anything invalid falls back to the defaults, so a bad edit never stops a giveaway from ending. */
export function normalizeOptions(raw: unknown): GiveawayOptions {
  const parsed = GiveawayOptionsSchema.safeParse(raw ?? {});
  if (parsed.success) return parsed.data;
  // Keep what is valid field by field (a bad color must not drop the winner roles).
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [k, schema] of Object.entries(GiveawayOptionsSchema.shape)) {
    const one = (schema as z.ZodTypeAny).safeParse(r[k]);
    if (one.success) out[k] = one.data;
  }
  return GiveawayOptionsSchema.parse(out);
}

// ---------- module settings ----------

export const MessageCounterConfigSchema = z.object({
  enabled: z.boolean().default(false),
  /** Seconds a member waits between two counted messages. 0 is off. */
  cooldownSec: z.number().int().min(0).max(MESSAGE_COUNTER_LIMITS.cooldownMaxSec).refine((n) => n === 0 || n >= MESSAGE_COUNTER_LIMITS.cooldownMinSec, 'must be 0 or at least 5 seconds').default(0),
  blacklistedChannelIds: z.array(snowflake).max(MESSAGE_COUNTER_LIMITS.blacklistChannelsMax).default([]),
  blacklistedRoleIds: z.array(snowflake).max(MESSAGE_COUNTER_LIMITS.blacklistRolesMax).default([]),
  /** Characters a message needs (spaces do not count, a custom emoji counts as one). 0 is off. */
  minChars: z.number().int().min(0).max(MESSAGE_COUNTER_LIMITS.minCharsMax).default(0),
  minWords: z.number().int().min(0).max(MESSAGE_COUNTER_LIMITS.minWordsMax).default(0),
  /** Roles given when a member reaches a number of messages (a multiple of 50). */
  roles: z
    .array(z.object({ messages: z.number().int().min(MESSAGE_COUNTER_LIMITS.roleStep).max(GIVEAWAY_LIMITS.messagesMax).refine((n) => n % MESSAGE_COUNTER_LIMITS.roleStep === 0, 'must be a multiple of 50'), roleIds: z.array(snowflake).min(1).max(MESSAGE_COUNTER_LIMITS.rolesPerCountMax) }))
    .max(MESSAGE_COUNTER_LIMITS.roleCountsMax)
    .default([]),
});
export type MessageCounterConfig = z.infer<typeof MessageCounterConfigSchema>;

/** A saved set of giveaway options a server can start giveaways from. */
export const GiveawayTemplateSchema = z.object({
  id: z.string().regex(/^[a-z0-9]{8}$/),
  name: z.string().trim().min(1).max(GIVEAWAY_LIMITS.templateNameMax),
  winners: z.number().int().min(1).max(GIVEAWAY_LIMITS.winnersMax).default(1),
  durationMs: DurationMs(GIVEAWAY_LIMITS.durationMinMs, GIVEAWAY_LIMITS.durationMaxMs).nullable().default(null),
  channelId: snowflake.nullable().default(null),
  requirements: z.record(z.unknown()).default({}),
  options: z.record(z.unknown()).default({}),
});
export type GiveawayTemplate = z.infer<typeof GiveawayTemplateSchema>;

export const GiveawaysConfigSchema = z.object({
  /** Send each winner a private message (their DMs may be closed; the channel message still mentions them). */
  dmWinners: z.boolean().default(true),
  /** Send the host a private message when their giveaway ends. */
  dmHost: z.boolean().default(true),
  /** Whether the member who started a giveaway may enter and win it. */
  hostCanWin: z.boolean().default(false),
  /** Every giveaway on this server needs Discord accounts at least this old (0 means no minimum). A giveaway can ask for more. */
  minAccountAgeDays: z.number().int().min(0).max(365).default(0),
  /** Roles that may create, schedule and reroll giveaways (Manage Server always may). */
  creatorRoleIds: roleList(GIVEAWAY_LIMITS.accessRolesMax),
  /** Roles with every giveaway permission, including editing and deleting. */
  managerRoleIds: roleList(GIVEAWAY_LIMITS.accessRolesMax),
  /** Every new giveaway asks entrants to solve a captcha. */
  requireCaptcha: z.boolean().default(false),
  /** List the server's giveaways on the public giveaways page, with an invite. */
  publicGiveaways: z.boolean().default(false),
  /** The channel the public invite is made for. Null: a channel the bot picks. */
  publicInviteChannelId: snowflake.nullable().default(null),
  /** The template new giveaways start from. */
  defaultTemplateId: z.string().regex(/^[a-z0-9]{8}$/).nullable().default(null),
  templates: z.array(GiveawayTemplateSchema).max(GIVEAWAY_LIMITS.templatesMax).default([]),
  messageCounter: MessageCounterConfigSchema.default({}),
});
export type GiveawaysConfig = z.infer<typeof GiveawaysConfigSchema>;

export const DEFAULT_GIVEAWAYS_CONFIG: GiveawaysConfig = GiveawaysConfigSchema.parse({});

/** Reads a stored module config. Anything invalid falls back to the defaults, so a bad edit never stops a giveaway from ending. */
export function normalizeGiveawaysConfig(raw: unknown): GiveawaysConfig {
  const parsed = GiveawaysConfigSchema.safeParse(raw ?? {});
  return parsed.success ? parsed.data : { ...DEFAULT_GIVEAWAYS_CONFIG };
}

/** Whether this member may create giveaways (Manage Server, a creator role or a manager role). */
export function canCreateGiveaways(config: Pick<GiveawaysConfig, 'creatorRoleIds' | 'managerRoleIds'>, member: { manageGuild: boolean; roleIds: readonly string[] }): boolean {
  return member.manageGuild || member.roleIds.some((r) => config.creatorRoleIds.includes(r) || config.managerRoleIds.includes(r));
}
/** Whether this member may edit, end and delete any giveaway (Manage Server or a manager role). */
export function canManageGiveaways(config: Pick<GiveawaysConfig, 'managerRoleIds'>, member: { manageGuild: boolean; roleIds: readonly string[] }): boolean {
  return member.manageGuild || member.roleIds.some((r) => config.managerRoleIds.includes(r));
}

// ---------- the giveaway itself ----------

export type GiveawayStatus = 'scheduled' | 'active' | 'ended';

/** What a member has to meet to enter (and still meet when the winners are drawn). 0, false, null or an empty list means "not required". */
export interface GiveawayRequirements {
  /** The member needs every one of these roles. */
  roleIds: string[];
  minLevel: number;
  minInvites: number;
  minAccountAgeDays: number;
  minServerDays: number;
  /** Server boosts. Discord only says whether a member boosts, so any number above 0 means "must be boosting". */
  minBoosts: number;
  /** The member wears this server's tag. */
  requireServerTag: boolean;
  /** Messages counted by the message counter. */
  dailyMessages: number;
  weeklyMessages: number;
  monthlyMessages: number;
  totalMessages: number;
  /** Minutes in the server's voice channels (all time). */
  voiceMinutes: number;
  /** Votes for the server on top.gg. */
  votes: number;
  /** Members with one of these roles skip every requirement above. */
  bypassRoleIds: string[];
  /** Members with one of these roles can not enter. */
  blacklistedRoleIds: string[];
}

export const NO_REQUIREMENTS: GiveawayRequirements = {
  roleIds: [],
  minLevel: 0,
  minInvites: 0,
  minAccountAgeDays: 0,
  minServerDays: 0,
  minBoosts: 0,
  requireServerTag: false,
  dailyMessages: 0,
  weeklyMessages: 0,
  monthlyMessages: 0,
  totalMessages: 0,
  voiceMinutes: 0,
  votes: 0,
  bypassRoleIds: [],
  blacklistedRoleIds: [],
};

const count = (v: unknown, max: number): number => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max ? v : 0);
const ids = (v: unknown, max: number): string[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && /^\d{17,20}$/.test(x)))].slice(0, max) : []);

/** Reads the stored requirements (a JSON column). Anything missing or wrong counts as "not required". The old single `roleId` still reads. */
export function normalizeRequirements(raw: unknown): GiveawayRequirements {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const legacy = typeof r.roleId === 'string' && /^\d{17,20}$/.test(r.roleId) ? [r.roleId] : [];
  return {
    roleIds: [...new Set([...legacy, ...ids(r.roleIds, GIVEAWAY_LIMITS.requiredRolesMax)])].slice(0, GIVEAWAY_LIMITS.requiredRolesMax),
    minLevel: count(r.minLevel, GIVEAWAY_LIMITS.levelMax),
    minInvites: count(r.minInvites, GIVEAWAY_LIMITS.invitesMax),
    minAccountAgeDays: count(r.minAccountAgeDays, GIVEAWAY_LIMITS.daysMax),
    minServerDays: count(r.minServerDays, GIVEAWAY_LIMITS.daysMax),
    minBoosts: count(r.minBoosts, GIVEAWAY_LIMITS.boostsMax),
    requireServerTag: r.requireServerTag === true,
    dailyMessages: count(r.dailyMessages, GIVEAWAY_LIMITS.messagesMax),
    weeklyMessages: count(r.weeklyMessages, GIVEAWAY_LIMITS.messagesMax),
    monthlyMessages: count(r.monthlyMessages, GIVEAWAY_LIMITS.messagesMax),
    totalMessages: count(r.totalMessages, GIVEAWAY_LIMITS.messagesMax),
    voiceMinutes: count(r.voiceMinutes, GIVEAWAY_LIMITS.voiceMinutesMax),
    votes: count(r.votes, GIVEAWAY_LIMITS.votesMax),
    bypassRoleIds: ids(r.bypassRoleIds, GIVEAWAY_LIMITS.bypassRolesMax),
    blacklistedRoleIds: ids(r.blacklistedRoleIds, GIVEAWAY_LIMITS.blacklistRolesMax),
  };
}

export const hasRequirements = (r: GiveawayRequirements): boolean =>
  r.roleIds.length > 0 || r.minLevel > 0 || r.minInvites > 0 || r.minAccountAgeDays > 0 || r.minServerDays > 0 || r.minBoosts > 0 || r.requireServerTag ||
  r.dailyMessages > 0 || r.weeklyMessages > 0 || r.monthlyMessages > 0 || r.totalMessages > 0 || r.voiceMinutes > 0 || r.votes > 0 || r.blacklistedRoleIds.length > 0;

/** What the engine, the renderer and the commands need to know about a giveaway. Times are epoch milliseconds. */
export interface GiveawayView {
  id: string;
  guildId: string;
  channelId: string;
  messageId: string | null;
  hostId: string;
  prize: string;
  winnersCount: number;
  requirements: GiveawayRequirements;
  options: GiveawayOptions;
  status: GiveawayStatus;
  /** How long it runs once it starts. */
  durationMs: number;
  /** When it opens (the creation time for an immediate giveaway). */
  startsAt: number;
  /** Null while it is still scheduled. */
  endsAt: number | null;
  endedAt: number | null;
  /** When the winners were saved. Null while an ended giveaway has not been drawn yet (a crash between the two is repaired by the timer). */
  drawnAt: number | null;
  /** The winner thread, once made. */
  threadId: string | null;
  /** True once the giveaway ended without a draw (fewer than the minimum entered). */
  cancelled: boolean;
  createdAt: number;
}

export interface GiveawayDraft {
  prize: string;
  winners: number;
  requirements: GiveawayRequirements;
  options?: GiveawayOptions;
}

export type GiveawayIssue =
  | 'prize' | 'winners' | 'level' | 'invites' | 'account_age' | 'server_days' | 'boosts' | 'messages' | 'voice' | 'votes'
  | 'participants' | 'drop_winners' | 'options';

/** The prize as typed: control characters removed, spaces collapsed, cut to size. Empty stays empty (and fails validation). */
export function cleanPrize(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, GIVEAWAY_LIMITS.prizeMax);
}

export function validateGiveaway(draft: GiveawayDraft): GiveawayIssue[] {
  const issues: GiveawayIssue[] = [];
  const r = draft.requirements;
  if (typeof draft.prize !== 'string' || draft.prize.trim().length === 0 || draft.prize.length > GIVEAWAY_LIMITS.prizeMax) issues.push('prize');
  if (!Number.isInteger(draft.winners) || draft.winners < 1 || draft.winners > GIVEAWAY_LIMITS.winnersMax) issues.push('winners');
  const bad = (n: number, max: number): boolean => !Number.isInteger(n) || n < 0 || n > max;
  if (bad(r.minLevel, GIVEAWAY_LIMITS.levelMax)) issues.push('level');
  if (bad(r.minInvites, GIVEAWAY_LIMITS.invitesMax)) issues.push('invites');
  if (bad(r.minAccountAgeDays, GIVEAWAY_LIMITS.daysMax)) issues.push('account_age');
  if (bad(r.minServerDays, GIVEAWAY_LIMITS.daysMax)) issues.push('server_days');
  if (bad(r.minBoosts, GIVEAWAY_LIMITS.boostsMax)) issues.push('boosts');
  if ([r.dailyMessages, r.weeklyMessages, r.monthlyMessages, r.totalMessages].some((n) => bad(n, GIVEAWAY_LIMITS.messagesMax))) issues.push('messages');
  if (bad(r.voiceMinutes, GIVEAWAY_LIMITS.voiceMinutesMax)) issues.push('voice');
  if (bad(r.votes, GIVEAWAY_LIMITS.votesMax)) issues.push('votes');
  const o = draft.options;
  if (o) {
    if (o.minParticipants !== null && o.maxParticipants !== null && o.maxParticipants < o.minParticipants) issues.push('participants');
    if (o.maxParticipants !== null && o.maxParticipants < draft.winners) issues.push('participants');
    if (o.drop && o.maxParticipants !== null && o.maxParticipants !== draft.winners) issues.push('drop_winners');
  }
  return issues;
}

// ---------- ids and component ids ----------

export const GIVEAWAY_ID_PATTERN = /^[a-z0-9]{8}$/;
const ID_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

/** Eight characters, no look-alikes. The caller checks nothing: the database key is unique and a clash is retried. */
export function newGiveawayId(random: () => number = Math.random): string {
  let out = '';
  for (let i = 0; i < 8; i++) out += ID_ALPHABET[Math.floor(random() * ID_ALPHABET.length)];
  return out;
}

export type GiveawayAction = 'enter' | 'leave' | 'claim' | 'entry_modal' | 'captcha_modal' | 'winner_modal';
const ACTION_CODE: Record<GiveawayAction, string> = { enter: 'e', leave: 'l', claim: 'c', entry_modal: 'm', captcha_modal: 'k', winner_modal: 'w' };
const CODE_ACTION = Object.fromEntries(Object.entries(ACTION_CODE).map(([a, c]) => [c, a])) as Record<string, GiveawayAction>;

/** The id of a giveaway component (a button or a form): `gw:<action>:<id>`, with an extra part for the captcha. */
export const giveawayComponentId = (action: GiveawayAction, id: string, extra?: string): string => `gw:${ACTION_CODE[action]}:${id}${extra ? `:${extra}` : ''}`;
/** The Enter button on a giveaway message. */
export const giveawayEnterId = (id: string): string => giveawayComponentId('enter', id);

/** Null for any id that is not a giveaway component, so other modules' components are never touched. */
export function parseGiveawayComponentId(customId: string): { giveawayId: string; action: GiveawayAction; extra: string | null } | null {
  const m = /^gw:([elcmkw]):([a-z0-9]{8})(?::([A-Za-z0-9_-]{1,40}))?$/.exec(customId);
  return m ? { giveawayId: m[2]!, action: CODE_ACTION[m[1]!]!, extra: m[3] ?? null } : null;
}

// ---------- extra entries ----------

/** How many entries a member gets: 1, plus (or instead, with the highest role) what their roles give. */
export function entryWeight(options: Pick<GiveawayOptions, 'extraEntries' | 'stackEntries'>, roleIds: readonly string[]): number {
  const mine = options.extraEntries.filter((e) => roleIds.includes(e.roleId)).map((e) => e.entries);
  if (mine.length === 0) return 1;
  return options.stackEntries ? mine.reduce((a, b) => a + b, 0) : Math.max(...mine);
}

/** A draw takes the smallest tickets. The smallest of `weight` random numbers makes a member with 5 entries 5 times as likely to be picked first as one with 1. */
export function weightedTicket(weight: number, ticket: () => number): number {
  let best = ticket();
  for (let i = 1; i < Math.min(weight, GIVEAWAY_LIMITS.extraEntriesMax * GIVEAWAY_LIMITS.extraEntryRolesMax); i++) best = Math.min(best, ticket());
  return best;
}

// ---------- eligibility (the anti-cheat core) ----------

/** What is known about a member at the moment of entering or being drawn. Counts only matter when required. */
export interface EntryFacts {
  userId: string;
  isBot: boolean;
  roleIds: readonly string[];
  /** Epoch ms. Taken from the user id, so it can not be faked. */
  accountCreatedAt: number;
  /** Epoch ms of joining this server, or null when Discord did not say. */
  joinedAt: number | null;
  level: number;
  invites: number;
  /** Whether the member boosts this server. */
  boosting: boolean;
  /** Whether the member wears this server's tag. */
  hasServerTag: boolean;
  messages: { daily: number; weekly: number; monthly: number; total: number };
  voiceMinutes: number;
  votes: number;
}

export const NO_FACTS: Omit<EntryFacts, 'userId' | 'isBot' | 'roleIds' | 'accountCreatedAt' | 'joinedAt'> = {
  level: 0,
  invites: 0,
  boosting: false,
  hasServerTag: false,
  messages: { daily: 0, weekly: 0, monthly: 0, total: 0 },
  voiceMinutes: 0,
  votes: 0,
};

export type Unmet =
  | { kind: 'bot' | 'host' | 'blacklisted' | 'server_tag' }
  | { kind: 'role'; roleId: string }
  | { kind: 'level' | 'invites' | 'boosts' | 'voice' | 'votes'; need: number; have: number }
  | { kind: 'messages'; period: 'daily' | 'weekly' | 'monthly' | 'total'; need: number; have: number }
  | { kind: 'account_age' | 'server_days'; need: number; have: number };

const DAY_MS = 86_400_000;

/**
 * Every reason a member can not take part, or an empty list when they can. The same function runs when a member presses Enter and
 * again for each candidate at the draw, so someone who left the role, dropped below the level or had invites removed after
 * entering is skipped (unless the giveaway keeps entries). Bots never take part and a blacklisted role never does. The host can not
 * win unless the server allows it. A bypass role skips every requirement. The account age is the larger of the giveaway's own
 * minimum and the server-wide one.
 */
export function checkEligibility(input: { requirements: GiveawayRequirements; settings: Pick<GiveawaysConfig, 'hostCanWin' | 'minAccountAgeDays'>; hostId: string; facts: EntryFacts; now: number }): Unmet[] {
  const { requirements: r, settings, facts, now } = input;
  const unmet: Unmet[] = [];
  if (facts.isBot) unmet.push({ kind: 'bot' });
  if (!settings.hostCanWin && facts.userId === input.hostId) unmet.push({ kind: 'host' });
  if (r.blacklistedRoleIds.some((id) => facts.roleIds.includes(id))) unmet.push({ kind: 'blacklisted' });
  if (unmet.length > 0) return unmet;
  const bypass = r.bypassRoleIds.some((id) => facts.roleIds.includes(id));
  // The server-wide account age is a safety rule, so a bypass role does not skip it.
  const ageNeed = bypass ? settings.minAccountAgeDays : Math.max(r.minAccountAgeDays, settings.minAccountAgeDays);
  const age = Math.max(0, Math.floor((now - facts.accountCreatedAt) / DAY_MS));
  if (ageNeed > 0 && age < ageNeed) unmet.push({ kind: 'account_age', need: ageNeed, have: age });
  if (bypass) return unmet;
  for (const roleId of r.roleIds) if (!facts.roleIds.includes(roleId)) unmet.push({ kind: 'role', roleId });
  if (r.minLevel > 0 && facts.level < r.minLevel) unmet.push({ kind: 'level', need: r.minLevel, have: facts.level });
  if (r.minInvites > 0 && facts.invites < r.minInvites) unmet.push({ kind: 'invites', need: r.minInvites, have: facts.invites });
  if (r.minServerDays > 0) {
    const have = facts.joinedAt === null ? 0 : Math.max(0, Math.floor((now - facts.joinedAt) / DAY_MS));
    if (have < r.minServerDays) unmet.push({ kind: 'server_days', need: r.minServerDays, have });
  }
  if (r.minBoosts > 0 && !facts.boosting) unmet.push({ kind: 'boosts', need: r.minBoosts, have: 0 });
  if (r.requireServerTag && !facts.hasServerTag) unmet.push({ kind: 'server_tag' });
  const msg = (period: 'daily' | 'weekly' | 'monthly' | 'total', need: number): void => {
    if (need > 0 && facts.messages[period] < need) unmet.push({ kind: 'messages', period, need, have: facts.messages[period] });
  };
  msg('daily', r.dailyMessages);
  msg('weekly', r.weeklyMessages);
  msg('monthly', r.monthlyMessages);
  msg('total', r.totalMessages);
  if (r.voiceMinutes > 0 && facts.voiceMinutes < r.voiceMinutes) unmet.push({ kind: 'voice', need: r.voiceMinutes, have: facts.voiceMinutes });
  if (r.votes > 0 && facts.votes < r.votes) unmet.push({ kind: 'votes', need: r.votes, have: facts.votes });
  return unmet;
}

/** The requirements as a dashboard form sends them (strict, so a typo is refused instead of dropped). */
export const GiveawayRequirementsSchema = z
  .object({
    roleIds: roleList(GIVEAWAY_LIMITS.requiredRolesMax),
    minLevel: z.number().int().min(0).max(GIVEAWAY_LIMITS.levelMax).default(0),
    minInvites: z.number().int().min(0).max(GIVEAWAY_LIMITS.invitesMax).default(0),
    minAccountAgeDays: z.number().int().min(0).max(GIVEAWAY_LIMITS.daysMax).default(0),
    minServerDays: z.number().int().min(0).max(GIVEAWAY_LIMITS.daysMax).default(0),
    minBoosts: z.number().int().min(0).max(GIVEAWAY_LIMITS.boostsMax).default(0),
    requireServerTag: z.boolean().default(false),
    dailyMessages: z.number().int().min(0).max(GIVEAWAY_LIMITS.messagesMax).default(0),
    weeklyMessages: z.number().int().min(0).max(GIVEAWAY_LIMITS.messagesMax).default(0),
    monthlyMessages: z.number().int().min(0).max(GIVEAWAY_LIMITS.messagesMax).default(0),
    totalMessages: z.number().int().min(0).max(GIVEAWAY_LIMITS.messagesMax).default(0),
    voiceMinutes: z.number().int().min(0).max(GIVEAWAY_LIMITS.voiceMinutesMax).default(0),
    votes: z.number().int().min(0).max(GIVEAWAY_LIMITS.votesMax).default(0),
    bypassRoleIds: roleList(GIVEAWAY_LIMITS.bypassRolesMax),
    blacklistedRoleIds: roleList(GIVEAWAY_LIMITS.blacklistRolesMax),
  })
  .strict();

/** A giveaway made from the dashboard: the channel, the prize, the winners, how long, and every option and requirement. */
export const GiveawayCreateSchema = z
  .object({
    channelId: snowflake,
    prize: z.string().trim().min(1).max(GIVEAWAY_LIMITS.prizeMax),
    winners: z.number().int().min(1).max(GIVEAWAY_LIMITS.winnersMax),
    durationMs: z.number().int().min(GIVEAWAY_LIMITS.durationMinMs).max(GIVEAWAY_LIMITS.durationMaxMs),
    /** Null starts it right away; a number schedules the start that far from now. */
    startInMs: z.number().int().min(GIVEAWAY_LIMITS.startDelayMinMs).max(GIVEAWAY_LIMITS.startDelayMaxMs).nullable().default(null),
    requirements: GiveawayRequirementsSchema.default({}),
    options: GiveawayOptionsSchema.strict().default({}),
  })
  .strict();
export type GiveawayCreateInput = z.infer<typeof GiveawayCreateSchema>;

/** Which lookups a giveaway needs (so one without those requirements costs no database read). */
export const needsLevel = (r: GiveawayRequirements): boolean => r.minLevel > 0;
export const needsInvites = (r: GiveawayRequirements): boolean => r.minInvites > 0;
export const needsMessages = (r: GiveawayRequirements): boolean => r.dailyMessages > 0 || r.weeklyMessages > 0 || r.monthlyMessages > 0 || r.totalMessages > 0;
export const needsVoice = (r: GiveawayRequirements): boolean => r.voiceMinutes > 0;
export const needsVotes = (r: GiveawayRequirements): boolean => r.votes > 0;

// ---------- message counter ----------

/** Whether a message counts: long enough in characters and words (spaces do not count, a custom emoji is one character). */
export function messageCounts(content: string, cfg: Pick<MessageCounterConfig, 'minChars' | 'minWords'>): boolean {
  if (cfg.minChars === 0 && cfg.minWords === 0) return true;
  const text = content.replace(/<a?:[A-Za-z0-9_]{2,32}:\d{17,20}>/g, '\u2022');
  if (cfg.minChars > 0 && [...text.replace(/\s+/g, '')].length < cfg.minChars) return false;
  if (cfg.minWords > 0 && text.split(/\s+/).filter(Boolean).length < cfg.minWords) return false;
  return true;
}

/** The day, the week (Monday) and the month of a time, in UTC, as the keys the counter stores. */
export function counterPeriods(nowMs: number): { day: string; week: string; month: string } {
  const d = new Date(nowMs);
  const iso = (x: Date): string => x.toISOString().slice(0, 10);
  const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - ((d.getUTCDay() + 6) % 7)));
  return { day: iso(d), week: iso(monday), month: `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01` };
}
