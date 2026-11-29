import { z } from 'zod';

/**
 * Part 9D: giveaways. Pure rules only (limits, settings, requirements, the eligibility check, ids and component ids), so the bot,
 * the dashboard (15D) and the ChangeRequest processor (10C) agree. The stored giveaways, entries and winners live in the database
 * (see the bot's `giveaways/store.ts`); the Discord side lives in `giveaways/platform.ts`.
 */
export const GIVEAWAY_LIMITS = {
  prizeMax: 200,
  /** Most winners one draw can pick. The winner message mentions every one of them, so it has to fit in one message. */
  winnersMax: 20,
  durationMinMs: 60_000,
  durationMaxMs: 60 * 86_400_000,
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
} as const;

// ---------- module settings ----------

export const GiveawaysConfigSchema = z.object({
  /** Send each winner a private message (their DMs may be closed; the channel message still mentions them). */
  dmWinners: z.boolean().default(true),
  /** Whether the member who started a giveaway may enter and win it. */
  hostCanWin: z.boolean().default(false),
  /** Every giveaway on this server needs Discord accounts at least this old (0 means no minimum). A giveaway can ask for more. */
  minAccountAgeDays: z.number().int().min(0).max(365).default(0),
});
export type GiveawaysConfig = z.infer<typeof GiveawaysConfigSchema>;

export const DEFAULT_GIVEAWAYS_CONFIG: GiveawaysConfig = { dmWinners: true, hostCanWin: false, minAccountAgeDays: 0 };

/** Reads a stored module config. Anything invalid falls back to the defaults, so a bad edit never stops a giveaway from ending. */
export function normalizeGiveawaysConfig(raw: unknown): GiveawaysConfig {
  const parsed = GiveawaysConfigSchema.safeParse(raw ?? {});
  return parsed.success ? parsed.data : { ...DEFAULT_GIVEAWAYS_CONFIG };
}

// ---------- the giveaway itself ----------

export type GiveawayStatus = 'scheduled' | 'active' | 'ended';

/** What a member has to meet to enter (and still meet when the winners are drawn). 0 or null means "not required". */
export interface GiveawayRequirements {
  roleId: string | null;
  minLevel: number;
  minInvites: number;
  minAccountAgeDays: number;
  minServerDays: number;
}

export const NO_REQUIREMENTS: GiveawayRequirements = { roleId: null, minLevel: 0, minInvites: 0, minAccountAgeDays: 0, minServerDays: 0 };

const count = (v: unknown, max: number): number => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max ? v : 0);

/** Reads the stored requirements (a JSON column). Anything missing or wrong counts as "not required". */
export function normalizeRequirements(raw: unknown): GiveawayRequirements {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    roleId: typeof r.roleId === 'string' && /^\d{17,20}$/.test(r.roleId) ? r.roleId : null,
    minLevel: count(r.minLevel, GIVEAWAY_LIMITS.levelMax),
    minInvites: count(r.minInvites, GIVEAWAY_LIMITS.invitesMax),
    minAccountAgeDays: count(r.minAccountAgeDays, GIVEAWAY_LIMITS.daysMax),
    minServerDays: count(r.minServerDays, GIVEAWAY_LIMITS.daysMax),
  };
}

export const hasRequirements = (r: GiveawayRequirements): boolean => r.roleId !== null || r.minLevel > 0 || r.minInvites > 0 || r.minAccountAgeDays > 0 || r.minServerDays > 0;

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
  createdAt: number;
}

export interface GiveawayDraft {
  prize: string;
  winners: number;
  requirements: GiveawayRequirements;
}

export type GiveawayIssue = 'prize' | 'winners' | 'level' | 'invites' | 'account_age' | 'server_days';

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

/** The Enter button on a giveaway message. */
export const giveawayEnterId = (id: string): string => `gw:e:${id}`;

/** Null for any id that is not a giveaway button, so other modules' components are never touched. */
export function parseGiveawayComponentId(customId: string): { giveawayId: string } | null {
  const m = /^gw:e:([a-z0-9]{8})$/.exec(customId);
  return m ? { giveawayId: m[1]! } : null;
}

// ---------- eligibility (the anti-cheat core) ----------

/** What is known about a member at the moment of entering or being drawn. `level` and `invites` only matter when required. */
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
}

export type Unmet =
  | { kind: 'bot' | 'host' }
  | { kind: 'role'; roleId: string }
  | { kind: 'level' | 'invites'; need: number; have: number }
  | { kind: 'account_age' | 'server_days'; need: number; have: number };

const DAY_MS = 86_400_000;

/**
 * Every reason a member can not take part, or an empty list when they can. The same function runs when a member presses Enter and
 * again for each candidate at the draw, so someone who left the role, dropped below the level or had invites removed after
 * entering is skipped. Bots never take part. The host can not win unless the server allows it. The account age is the larger of the
 * giveaway's own minimum and the server-wide one.
 */
export function checkEligibility(input: { requirements: GiveawayRequirements; settings: Pick<GiveawaysConfig, 'hostCanWin' | 'minAccountAgeDays'>; hostId: string; facts: EntryFacts; now: number }): Unmet[] {
  const { requirements: r, settings, facts, now } = input;
  const unmet: Unmet[] = [];
  if (facts.isBot) unmet.push({ kind: 'bot' });
  if (!settings.hostCanWin && facts.userId === input.hostId) unmet.push({ kind: 'host' });
  if (r.roleId !== null && !facts.roleIds.includes(r.roleId)) unmet.push({ kind: 'role', roleId: r.roleId });
  if (r.minLevel > 0 && facts.level < r.minLevel) unmet.push({ kind: 'level', need: r.minLevel, have: facts.level });
  if (r.minInvites > 0 && facts.invites < r.minInvites) unmet.push({ kind: 'invites', need: r.minInvites, have: facts.invites });
  const ageNeed = Math.max(r.minAccountAgeDays, settings.minAccountAgeDays);
  if (ageNeed > 0) {
    const have = Math.max(0, Math.floor((now - facts.accountCreatedAt) / DAY_MS));
    if (have < ageNeed) unmet.push({ kind: 'account_age', need: ageNeed, have });
  }
  if (r.minServerDays > 0) {
    const have = facts.joinedAt === null ? 0 : Math.max(0, Math.floor((now - facts.joinedAt) / DAY_MS));
    if (have < r.minServerDays) unmet.push({ kind: 'server_days', need: r.minServerDays, have });
  }
  return unmet;
}

/** Whether the level or the invite count must be looked up (so a giveaway without those requirements costs no database read). */
export const needsLevel = (r: GiveawayRequirements): boolean => r.minLevel > 0;
export const needsInvites = (r: GiveawayRequirements): boolean => r.minInvites > 0;
