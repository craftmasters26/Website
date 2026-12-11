import { LADDER_ACTIONS, AUTOMOD_LIMITS, type LadderAction } from './automod';

/**
 * AutoMod "Heat System" as pure data and functions, so the bot, the API and the dashboard agree.
 *
 * Every message a member sends adds a little heat (each filter has its own amount). Heat cools down every second.
 * When a member's heat reaches the maximum, the filter that pushed it over decides the punishment, and the heat goes back down.
 * The strike ladder in `automod.ts` stays available as the other mode.
 */

export const AUTOMOD_MODES = ['ladder', 'heat'] as const;
export type AutoModMode = (typeof AUTOMOD_MODES)[number];

export const HEAT_LIMITS = {
  maxHeatMin: 10,
  maxHeatMax: 1_000,
  /** Heat removed per second, in percent of the maximum heat. */
  degradationMax: 100,
  heatPerHitMax: 1_000,
  durationMaxMinutes: AUTOMOD_LIMITS.timeoutMaxMinutes,
  multiplierMinPercent: 100,
  multiplierMaxPercent: 1_000,
  hourCapMax: 500,
  inactiveMessagesMax: 1_000,
  lockdownMentionsMax: 1_000,
  lockdownWindowMaxSec: 600,
  /** How far back repeated punishments count towards the timeout multiplier. */
  multiplierMemoryHours: 24,
  multiplierStepsMax: 10,
} as const;

// ---------------------------------------------------------------- settings shapes

/** Heat, cooling and the heat reset. */
export interface HeatSettings {
  /** The heat a member must reach to be punished (percent, normally 100). */
  maxHeat: number;
  /** Heat removed every second (percent). */
  degradationPerSec: number;
  /** Put the member back to 0 heat after punishing them. Off: they keep what is left, so the next message is punished again. */
  resetAfterPunishment: boolean;
}

/** How long automatic timeouts last, and whether repeat offenders get longer ones. */
export interface AutoTimeoutSettings {
  enabled: boolean;
  /** Timeout for a normal filter, when the filter's own duration is 0 (automatic). */
  regularMinutes: number;
  /** Timeout for the capital-letter filter (the "CAP" strike). */
  capMinutes: number;
  /** Each repeat punishment inside 24 hours multiplies the timeout. */
  multiply: boolean;
  /** 150 means every repeat lasts one and a half times as long as the one before. */
  multiplierPercent: number;
}

/** What a filter does when it pushes a member over the maximum. `durationMinutes` 0 means "use the automatic timeout". */
export interface FilterPunishment {
  action: LadderAction;
  durationMinutes: number;
}

export interface HeatFilter extends FilterPunishment {
  enabled: boolean;
  heat: number;
}

export interface SimilarMessageFilter extends HeatFilter {
  /** 0 to 1: how alike two messages must be to count as the same. */
  ratio: number;
}

export interface CharactersFilter extends FilterPunishment {
  enabled: boolean;
  /** Heat per lowercase character and per uppercase character (a long shout adds up quickly). */
  lowerHeat: number;
  upperHeat: number;
}

export interface InactiveChannelFilter extends HeatFilter {
  /** A channel with fewer than this many messages in the last hour counts as inactive. */
  inactiveMessages: number;
}

export interface MentionKind {
  enabled: boolean;
  heat: number;
}

export interface MentionsFilter extends FilterPunishment {
  enabled: boolean;
  /** More pings than this inside one hour is punished at once, whatever the heat. */
  hourCap: number;
  user: MentionKind;
  role: MentionKind;
  everyone: MentionKind;
}

export interface AttachmentsFilter extends FilterPunishment {
  enabled: boolean;
  embeds: MentionKind;
  images: MentionKind;
  files: MentionKind;
  links: MentionKind;
  stickers: MentionKind;
}

export interface MaliciousLinksFilter extends FilterPunishment {
  /** Known phishing and look-alike domains. */
  badWebsites: boolean;
  /** Nitro and Steam scam wording and links. */
  scamLinks: boolean;
  heat: number;
}

export interface NsfwLinksFilter extends FilterPunishment {
  detect: boolean;
  /** Follow link shorteners to see where they lead. */
  crawlShorteners: boolean;
  heat: number;
}

export interface HeatFilters {
  regularMessage: HeatFilter;
  similarMessage: SimilarMessageFilter;
  emojis: HeatFilter;
  newLines: HeatFilter;
  zalgo: HeatFilter;
  characters: CharactersFilter;
  suspicion: HeatFilter;
  inactiveChannel: InactiveChannelFilter;
  mentions: MentionsFilter;
  attachments: AttachmentsFilter;
  inviteLinks: HeatFilter;
  maliciousLinks: MaliciousLinksFilter;
  nsfwLinks: NsfwLinksFilter;
}
export type HeatFilterId = keyof HeatFilters;
export const HEAT_FILTER_IDS = ['regularMessage', 'similarMessage', 'emojis', 'newLines', 'zalgo', 'characters', 'suspicion', 'inactiveChannel', 'mentions', 'attachments', 'inviteLinks', 'maliciousLinks', 'nsfwLinks'] as const satisfies readonly HeatFilterId[];

/** When mentions flood the server, lock it down. Strike and join-raid triggers are shown as "soon" on the dashboard. */
export interface AutoLockdownSettings {
  enabled: boolean;
  mentions: {
    enabled: boolean;
    /** This many mentions (users, roles, everyone) in the whole server ... */
    count: number;
    /** ... inside this many seconds start a lockdown. */
    windowSec: number;
  };
}

export interface HeatConfig {
  mode: AutoModMode;
  heat: HeatSettings;
  autoTimeouts: AutoTimeoutSettings;
  filters: HeatFilters;
  autoLockdown: AutoLockdownSettings;
}

// ---------------------------------------------------------------- defaults (taken from the dashboard design)

const base = (enabled: boolean, heat: number): HeatFilter => ({ enabled, heat, action: 'timeout', durationMinutes: 0 });
const kind = (heat: number): MentionKind => ({ enabled: true, heat });

export const DEFAULT_HEAT_SETTINGS: HeatSettings = { maxHeat: 100, degradationPerSec: 5, resetAfterPunishment: false };
export const DEFAULT_AUTO_TIMEOUTS: AutoTimeoutSettings = { enabled: true, regularMinutes: 1, capMinutes: 11, multiply: false, multiplierPercent: 150 };
export const DEFAULT_AUTO_LOCKDOWN: AutoLockdownSettings = { enabled: false, mentions: { enabled: false, count: 50, windowSec: 3 } };

export function defaultHeatFilters(): HeatFilters {
  return {
    regularMessage: base(true, 15),
    similarMessage: { ...base(true, 22), ratio: 0.8 },
    emojis: base(false, 9),
    newLines: base(false, 5),
    zalgo: base(false, 1.5),
    characters: { enabled: false, lowerHeat: 0.08, upperHeat: 0.12, action: 'timeout', durationMinutes: 0 },
    suspicion: base(false, 7),
    inactiveChannel: { ...base(false, 25), inactiveMessages: 10 },
    mentions: { enabled: true, action: 'timeout', durationMinutes: 0, hourCap: 20, user: kind(15), role: kind(20), everyone: kind(100) },
    attachments: { enabled: true, action: 'timeout', durationMinutes: 0, embeds: kind(15), images: kind(20), files: kind(15), links: kind(10), stickers: kind(15) },
    inviteLinks: base(false, 100),
    maliciousLinks: { badWebsites: false, scamLinks: true, heat: 100, action: 'timeout', durationMinutes: 0 },
    nsfwLinks: { detect: false, crawlShorteners: false, heat: 100, action: 'timeout', durationMinutes: 0 },
  };
}

export const DEFAULT_HEAT_CONFIG: HeatConfig = {
  mode: 'ladder',
  heat: { ...DEFAULT_HEAT_SETTINGS },
  autoTimeouts: { ...DEFAULT_AUTO_TIMEOUTS },
  filters: defaultHeatFilters(),
  autoLockdown: { enabled: false, mentions: { ...DEFAULT_AUTO_LOCKDOWN.mentions } },
};

// ---------------------------------------------------------------- normalizing (never throws)

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const bool = (v: unknown, d: boolean): boolean => (typeof v === 'boolean' ? v : d);
function int(v: unknown, min: number, max: number, d: number): number {
  return typeof v === 'number' && Number.isInteger(v) ? Math.min(max, Math.max(min, v)) : d;
}
/** A number with at most `places` decimals, clamped. */
function num(v: unknown, min: number, max: number, d: number, places = 2): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return d;
  const f = 10 ** places;
  return Math.round(Math.min(max, Math.max(min, v)) * f) / f;
}
const action = (v: unknown, d: LadderAction): LadderAction => (typeof v === 'string' && (LADDER_ACTIONS as readonly string[]).includes(v) ? (v as LadderAction) : d);

function punishment(raw: unknown, d: FilterPunishment): FilterPunishment {
  const r = isRecord(raw) ? raw : {};
  return { action: action(r.action, d.action), durationMinutes: int(r.durationMinutes, 0, HEAT_LIMITS.durationMaxMinutes, d.durationMinutes) };
}
function heatFilter(raw: unknown, d: HeatFilter): HeatFilter {
  const r = isRecord(raw) ? raw : {};
  return { enabled: bool(r.enabled, d.enabled), heat: num(r.heat, 0, HEAT_LIMITS.heatPerHitMax, d.heat), ...punishment(r, d) };
}
function mentionKind(raw: unknown, d: MentionKind): MentionKind {
  const r = isRecord(raw) ? raw : {};
  return { enabled: bool(r.enabled, d.enabled), heat: num(r.heat, 0, HEAT_LIMITS.heatPerHitMax, d.heat) };
}

export function normalizeHeatFilters(raw: unknown): HeatFilters {
  const d = defaultHeatFilters();
  const r = isRecord(raw) ? raw : {};
  const ch = isRecord(r.characters) ? r.characters : {};
  const sim = isRecord(r.similarMessage) ? r.similarMessage : {};
  const inactive = isRecord(r.inactiveChannel) ? r.inactiveChannel : {};
  const men = isRecord(r.mentions) ? r.mentions : {};
  const att = isRecord(r.attachments) ? r.attachments : {};
  const mal = isRecord(r.maliciousLinks) ? r.maliciousLinks : {};
  const nsfw = isRecord(r.nsfwLinks) ? r.nsfwLinks : {};
  return {
    regularMessage: heatFilter(r.regularMessage, d.regularMessage),
    similarMessage: { ...heatFilter(sim, d.similarMessage), ratio: num(sim.ratio, 0.1, 1, d.similarMessage.ratio) },
    emojis: heatFilter(r.emojis, d.emojis),
    newLines: heatFilter(r.newLines, d.newLines),
    zalgo: heatFilter(r.zalgo, d.zalgo),
    characters: {
      enabled: bool(ch.enabled, d.characters.enabled),
      lowerHeat: num(ch.lowerHeat, 0, 100, d.characters.lowerHeat, 3),
      upperHeat: num(ch.upperHeat, 0, 100, d.characters.upperHeat, 3),
      ...punishment(ch, d.characters),
    },
    suspicion: heatFilter(r.suspicion, d.suspicion),
    inactiveChannel: { ...heatFilter(inactive, d.inactiveChannel), inactiveMessages: int(inactive.inactiveMessages, 1, HEAT_LIMITS.inactiveMessagesMax, d.inactiveChannel.inactiveMessages) },
    mentions: {
      enabled: bool(men.enabled, d.mentions.enabled),
      hourCap: int(men.hourCap, 1, HEAT_LIMITS.hourCapMax, d.mentions.hourCap),
      user: mentionKind(men.user, d.mentions.user),
      role: mentionKind(men.role, d.mentions.role),
      everyone: mentionKind(men.everyone, d.mentions.everyone),
      ...punishment(men, d.mentions),
    },
    attachments: {
      enabled: bool(att.enabled, d.attachments.enabled),
      embeds: mentionKind(att.embeds, d.attachments.embeds),
      images: mentionKind(att.images, d.attachments.images),
      files: mentionKind(att.files, d.attachments.files),
      links: mentionKind(att.links, d.attachments.links),
      stickers: mentionKind(att.stickers, d.attachments.stickers),
      ...punishment(att, d.attachments),
    },
    inviteLinks: heatFilter(r.inviteLinks, d.inviteLinks),
    maliciousLinks: {
      badWebsites: bool(mal.badWebsites, d.maliciousLinks.badWebsites),
      scamLinks: bool(mal.scamLinks, d.maliciousLinks.scamLinks),
      heat: num(mal.heat, 0, HEAT_LIMITS.heatPerHitMax, d.maliciousLinks.heat),
      ...punishment(mal, d.maliciousLinks),
    },
    nsfwLinks: {
      detect: bool(nsfw.detect, d.nsfwLinks.detect),
      crawlShorteners: bool(nsfw.crawlShorteners, d.nsfwLinks.crawlShorteners),
      heat: num(nsfw.heat, 0, HEAT_LIMITS.heatPerHitMax, d.nsfwLinks.heat),
      ...punishment(nsfw, d.nsfwLinks),
    },
  };
}

/** Everything the heat system stores inside the `automod` module config, cleaned. Bad values fall back to defaults. */
export function normalizeHeatConfig(raw: unknown): HeatConfig {
  const r = isRecord(raw) ? raw : {};
  const h = isRecord(r.heat) ? r.heat : {};
  const t = isRecord(r.autoTimeouts) ? r.autoTimeouts : {};
  const l = isRecord(r.autoLockdown) ? r.autoLockdown : {};
  const lm = isRecord(l.mentions) ? l.mentions : {};
  const d = DEFAULT_HEAT_CONFIG;
  return {
    mode: typeof r.mode === 'string' && (AUTOMOD_MODES as readonly string[]).includes(r.mode) ? (r.mode as AutoModMode) : d.mode,
    heat: {
      maxHeat: int(h.maxHeat, HEAT_LIMITS.maxHeatMin, HEAT_LIMITS.maxHeatMax, d.heat.maxHeat),
      degradationPerSec: num(h.degradationPerSec, 0, HEAT_LIMITS.degradationMax, d.heat.degradationPerSec),
      resetAfterPunishment: bool(h.resetAfterPunishment, d.heat.resetAfterPunishment),
    },
    autoTimeouts: {
      enabled: bool(t.enabled, d.autoTimeouts.enabled),
      regularMinutes: int(t.regularMinutes, 1, HEAT_LIMITS.durationMaxMinutes, d.autoTimeouts.regularMinutes),
      capMinutes: int(t.capMinutes, 1, HEAT_LIMITS.durationMaxMinutes, d.autoTimeouts.capMinutes),
      multiply: bool(t.multiply, d.autoTimeouts.multiply),
      multiplierPercent: int(t.multiplierPercent, HEAT_LIMITS.multiplierMinPercent, HEAT_LIMITS.multiplierMaxPercent, d.autoTimeouts.multiplierPercent),
    },
    filters: normalizeHeatFilters(r.filters),
    autoLockdown: {
      enabled: bool(l.enabled, d.autoLockdown.enabled),
      mentions: {
        enabled: bool(lm.enabled, d.autoLockdown.mentions.enabled),
        count: int(lm.count, 2, HEAT_LIMITS.lockdownMentionsMax, d.autoLockdown.mentions.count),
        windowSec: int(lm.windowSec, 1, HEAT_LIMITS.lockdownWindowMaxSec, d.autoLockdown.mentions.windowSec),
      },
    },
  };
}

// ---------------------------------------------------------------- heat and cooling

export interface HeatState {
  /** Heat at time `at`. */
  heat: number;
  at: number;
}

const round3 = (n: number): number => Math.round(n * 1000) / 1000;

/** Heat now: it loses `degradationPerSec` percent of the maximum every second, never below 0. */
export function decayHeat(state: HeatState, now: number, s: Pick<HeatSettings, 'maxHeat' | 'degradationPerSec'>): HeatState {
  if (state.heat <= 0) return { heat: 0, at: now };
  const seconds = Math.max(0, now - state.at) / 1000;
  const lost = (s.degradationPerSec / 100) * s.maxHeat * seconds;
  return { heat: round3(Math.max(0, state.heat - lost)), at: now };
}

/** Cools the old heat, then adds `amount`. The result is capped at twice the maximum so one huge message cannot build a debt that lasts for minutes. */
export function addHeat(state: HeatState | null, amount: number, now: number, s: Pick<HeatSettings, 'maxHeat' | 'degradationPerSec'>): HeatState {
  const cooled = decayHeat(state ?? { heat: 0, at: now }, now, s);
  return { heat: round3(Math.min(s.maxHeat * 2, cooled.heat + Math.max(0, amount))), at: now };
}

/** How long a stored heat value stays useful: until it would have cooled completely. Used as the Redis TTL. */
export function heatTtlMs(state: HeatState, s: Pick<HeatSettings, 'maxHeat' | 'degradationPerSec'>): number {
  const perSec = Math.max(0.0001, (s.degradationPerSec / 100) * s.maxHeat);
  return Math.ceil((state.heat / perSec) * 1000) + 60_000;
}

/** A member is punished when heat reaches the maximum. */
export const isOverheated = (heat: number, s: Pick<HeatSettings, 'maxHeat'>): boolean => heat >= s.maxHeat;

// ---------------------------------------------------------------- the punishment

/** One filter's contribution to a message. `heat` is what it adds; the punishment applies if it is the one that tips the member over. */
export interface HeatContribution extends FilterPunishment {
  filter: HeatFilterId;
  heat: number;
  /** The capital-letter filter uses the "CAP" timeout. */
  isCaps?: boolean;
  /** Punish at once, whatever the heat (the hourly ping cap). */
  immediate?: boolean;
  detail?: string;
}

/** The contribution that decides the punishment: an immediate one first, otherwise the hottest. */
export function decidingContribution(list: readonly HeatContribution[]): HeatContribution | null {
  if (list.length === 0) return null;
  return list.find((c) => c.immediate) ?? [...list].sort((a, b) => b.heat - a.heat)[0] ?? null;
}

/** Total heat of a message. */
export const totalHeat = (list: readonly HeatContribution[]): number => round3(list.reduce((sum, c) => sum + c.heat, 0));

/**
 * How long a timeout lasts. A filter's own duration wins when it is set; otherwise the automatic timeout applies
 * (the CAP one for capitals). `repeats` is how many times this member was already punished in the last 24 hours:
 * with "multiply" on, each one makes the timeout `multiplierPercent` percent as long again (compounding, never above Discord's 28 days).
 */
export function timeoutMinutesFor(c: Pick<HeatContribution, 'durationMinutes' | 'isCaps'>, t: AutoTimeoutSettings, repeats: number): number {
  let minutes = c.durationMinutes > 0 ? c.durationMinutes : c.isCaps ? t.capMinutes : t.regularMinutes;
  if (t.enabled && t.multiply && repeats > 0) {
    minutes *= Math.pow(t.multiplierPercent / 100, Math.min(repeats, HEAT_LIMITS.multiplierStepsMax));
  }
  return Math.min(AUTOMOD_LIMITS.timeoutMaxMinutes, Math.max(1, Math.round(minutes)));
}

// ---------------------------------------------------------------- measuring a message

/** How alike two texts are, from 0 to 1 (Dice coefficient over letter pairs). Case, spacing and hidden characters do not matter. */
export function similarity(a: string, b: string): number {
  const x = a.toLowerCase().replace(/\s+/g, ' ').trim();
  const y = b.toLowerCase().replace(/\s+/g, ' ').trim();
  if (x.length === 0 && y.length === 0) return 1;
  if (x === y) return 1;
  if (x.length < 2 || y.length < 2) return 0;
  const pairs = new Map<string, number>();
  for (let i = 0; i < x.length - 1; i++) {
    const p = x.slice(i, i + 2);
    pairs.set(p, (pairs.get(p) ?? 0) + 1);
  }
  let overlap = 0;
  for (let i = 0; i < y.length - 1; i++) {
    const p = y.slice(i, i + 2);
    const n = pairs.get(p) ?? 0;
    if (n > 0) {
      pairs.set(p, n - 1);
      overlap += 1;
    }
  }
  return (2 * overlap) / (x.length - 1 + (y.length - 1));
}

export const countNewlines = (text: string): number => (text.match(/\n/g) ?? []).length;

/** Lowercase and uppercase letters in a message (links, mentions and emoji codes do not count). */
export function countLetters(text: string): { lower: number; upper: number } {
  const cleaned = text.replace(/(?:https?:\/\/|www\.)\S+/gi, ' ').replace(/<a?:\w{2,32}:\d{15,25}>/g, ' ').replace(/<(?:@[!&]?|#)\d{15,25}>/g, ' ');
  return { lower: cleaned.match(/\p{Ll}/gu)?.length ?? 0, upper: cleaned.match(/[\p{Lu}\p{Lt}]/gu)?.length ?? 0 };
}

const EMOJI_RE = /<a?:\w{2,32}:\d{15,25}>|\p{Extended_Pictographic}|\p{Regional_Indicator}{2}/gu;
export const countEmojis = (text: string): number => text.match(EMOJI_RE)?.length ?? 0;

/** Zalgo: a pile of stacked combining marks on one letter, or hidden characters. */
export function hasZalgo(text: string, markStack = 4): boolean {
  return new RegExp(`\\p{M}{${markStack},}`, 'u').test(text);
}

export interface SuspicionFacts {
  /** Account age in days, or null when unknown. */
  accountAgeDays: number | null;
  hasDefaultAvatar: boolean;
  /** Days since they joined this server, or null when unknown. */
  memberAgeDays: number | null;
}

/** A "suspicious member": a very young account, or a default picture on a young account that has just joined. */
export function isSuspicious(f: SuspicionFacts): boolean {
  if (f.accountAgeDays !== null && f.accountAgeDays < 3) return true;
  return f.hasDefaultAvatar && f.accountAgeDays !== null && f.accountAgeDays < 14 && f.memberAgeDays !== null && f.memberAgeDays < 2;
}

/** What a message contains, as plain numbers, for the filters below. Built by the bot from the Discord message. */
export interface HeatMessageFacts {
  content: string;
  mentionedUserCount: number;
  mentionedRoleCount: number;
  mentionsEveryone: boolean;
  embedCount: number;
  imageCount: number;
  fileCount: number;
  stickerCount: number;
  hasLinks: boolean;
  hasInvite: boolean;
  suspicious: boolean;
}

/** What the bot knows from earlier messages (read from Redis). */
export interface HeatHistory {
  /** The member's previous message text, or null. */
  previousContent: string | null;
  /** Messages in this channel in the last hour (including this one). */
  channelMessagesLastHour: number;
  /** Pings by this member in the last hour (including this message's pings). */
  pingsLastHour: number;
}

/**
 * The heat each filter adds for one message. Content-only: link reputation (phishing, NSFW) is decided by the bot, which has the
 * blocklists, and added as its own contributions. Nothing here keeps message text.
 */
export function contributionsFor(f: HeatMessageFacts, h: HeatHistory, filters: HeatFilters): HeatContribution[] {
  const out: HeatContribution[] = [];
  const add = (filter: HeatFilterId, heat: number, p: FilterPunishment, extra: Partial<HeatContribution> = {}): void => {
    if (heat > 0) out.push({ filter, heat, action: p.action, durationMinutes: p.durationMinutes, ...extra });
  };

  const regular = filters.regularMessage;
  if (regular.enabled) add('regularMessage', regular.heat, regular);

  const similar = filters.similarMessage;
  if (similar.enabled && h.previousContent !== null && f.content.trim().length > 0 && similarity(f.content, h.previousContent) >= similar.ratio) {
    add('similarMessage', similar.heat, similar, { detail: 'a message very like the one before' });
  }

  if (filters.emojis.enabled) {
    const n = countEmojis(f.content);
    if (n > 0) add('emojis', filters.emojis.heat * n, filters.emojis, { detail: `${n} emoji` });
  }
  if (filters.newLines.enabled) {
    const n = countNewlines(f.content);
    if (n > 0) add('newLines', filters.newLines.heat * n, filters.newLines, { detail: `${n} new lines` });
  }
  if (filters.zalgo.enabled && hasZalgo(f.content)) add('zalgo', filters.zalgo.heat, filters.zalgo, { detail: 'zalgo characters' });

  const chars = filters.characters;
  if (chars.enabled) {
    const { lower, upper } = countLetters(f.content);
    add('characters', lower * chars.lowerHeat + upper * chars.upperHeat, chars, { isCaps: upper > lower, detail: `${lower + upper} letters` });
  }

  if (filters.suspicion.enabled && f.suspicious) add('suspicion', filters.suspicion.heat, filters.suspicion, { detail: 'a suspicious member' });

  const inactive = filters.inactiveChannel;
  if (inactive.enabled && h.channelMessagesLastHour <= inactive.inactiveMessages) {
    add('inactiveChannel', inactive.heat, inactive, { detail: 'a message in a quiet channel' });
  }

  const men = filters.mentions;
  if (men.enabled) {
    let heat = 0;
    if (men.user.enabled) heat += men.user.heat * f.mentionedUserCount;
    if (men.role.enabled) heat += men.role.heat * f.mentionedRoleCount;
    if (men.everyone.enabled && f.mentionsEveryone) heat += men.everyone.heat;
    const pings = f.mentionedUserCount + f.mentionedRoleCount + (f.mentionsEveryone ? 1 : 0);
    add('mentions', heat, men);
    if (pings > 0 && h.pingsLastHour > men.hourCap) {
      out.push({ filter: 'mentions', heat: Math.max(heat, 0.001), action: men.action, durationMinutes: men.durationMinutes, immediate: true, detail: `more than ${men.hourCap} pings in an hour` });
    }
  }

  const att = filters.attachments;
  if (att.enabled) {
    let heat = 0;
    if (att.embeds.enabled) heat += att.embeds.heat * f.embedCount;
    if (att.images.enabled) heat += att.images.heat * f.imageCount;
    if (att.files.enabled) heat += att.files.heat * f.fileCount;
    if (att.links.enabled && f.hasLinks) heat += att.links.heat;
    if (att.stickers.enabled) heat += att.stickers.heat * f.stickerCount;
    add('attachments', heat, att);
  }

  if (filters.inviteLinks.enabled && f.hasInvite) add('inviteLinks', filters.inviteLinks.heat, filters.inviteLinks, { detail: 'a server invite' });
  return out;
}

/**
 * In heat mode these classic AutoMod rules step aside: the heat filters above do their job (so a message is never punished twice).
 * Every other rule (bad words, link lists, images, webhook abuse, coordinated spam) keeps working as before.
 */
export const HEAT_REPLACED_RULES: ReadonlySet<string> = new Set(['spam_flood', 'duplicate_messages', 'mass_mentions', 'everyone_abuse', 'invites', 'phishing', 'scam_text', 'caps', 'emoji_spam', 'zalgo']);
