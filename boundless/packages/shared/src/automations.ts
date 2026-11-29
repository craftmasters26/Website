/**
 * Automations (Phase 5 item 3): trigger, conditions, actions.
 * Pure data and helpers only (no zod, no discord.js), so the bot, the API and the dashboard share them.
 *
 * Safety rules baked in here:
 * - an action that needs a member is refused for triggers that have no member (schedule) or no longer have one (leave);
 * - a webhook action may only call a public https address (see `isSafeWebhookUrl`; the bot also checks the resolved IPs);
 * - rendered text can never ping @everyone or @here.
 */
export const AUTOMATION_TRIGGERS = ['memberJoin', 'memberLeave', 'keyword', 'reactionAdd', 'roleAdd', 'schedule', 'levelUp'] as const;
export type AutomationTriggerType = (typeof AUTOMATION_TRIGGERS)[number];
export const AUTOMATION_CONDITIONS = ['role', 'channel', 'accountAge', 'level'] as const;
export type AutomationConditionType = (typeof AUTOMATION_CONDITIONS)[number];
export const AUTOMATION_ACTIONS = ['sendMessage', 'addRole', 'removeRole', 'timeout', 'createChannel', 'callWebhook'] as const;
export type AutomationActionType = (typeof AUTOMATION_ACTIONS)[number];

export const AUTOMATION_LIMITS = {
  nameMax: 60,
  conditionsMax: 5,
  actionsMax: 5,
  keywordsMax: 20,
  keywordMax: 50,
  idsPerConditionMax: 10,
  contentMax: 2000,
  channelNameMax: 100,
  urlMax: 512,
  emojiMax: 64,
  timeoutMaxMinutes: 40_320,
  cooldownMaxSec: 86_400,
  defaultCooldownSec: 5,
  minIntervalMinutes: 5,
  maxIntervalMinutes: 10_080,
  /** Execution limits (loop and abuse protection). */
  runsPerGuildPerMinute: 60,
  runsPerAutomationPerMinuteBreaker: 30,
  breakerPauseSec: 900,
  maxChainDepth: 3,
  chainMarkerTtlSec: 20,
  createChannelPerGuildPerDay: 10,
  webhookPerGuildPerHour: 120,
  runTimeoutMs: 15_000,
  webhookTimeoutMs: 5000,
  historyPerGuildMax: 50,
  historyTtlSec: 14 * 86_400,
  /** A scheduled run that nobody picked up for this long is dropped (and registered again by the next reconcile). */
  scheduleStaleMs: 60 * 60_000,
} as const;

export type AutomationSchedule = { kind: 'interval'; everyMinutes: number } | { kind: 'daily'; time: string; timezone: string };

export type AutomationTrigger =
  | { type: 'memberJoin' }
  | { type: 'memberLeave' }
  | { type: 'keyword'; keywords: string[]; match: 'word' | 'contains' }
  | { type: 'reactionAdd'; emoji: string; messageId: string | null }
  | { type: 'roleAdd'; roleId: string }
  | { type: 'schedule'; schedule: AutomationSchedule }
  | { type: 'levelUp'; level: number | null };

export type AutomationCondition =
  | { type: 'role'; mode: 'has' | 'lacks'; roleIds: string[] }
  | { type: 'channel'; mode: 'in' | 'notIn'; channelIds: string[] }
  | { type: 'accountAge'; minDays: number | null; maxDays: number | null }
  | { type: 'level'; min: number | null; max: number | null };

export type AutomationAction =
  | { type: 'sendMessage'; target: 'channel' | 'dm'; channelId: string | null; content: string; embed: boolean }
  | { type: 'addRole'; roleId: string }
  | { type: 'removeRole'; roleId: string }
  | { type: 'timeout'; minutes: number }
  | { type: 'createChannel'; name: string; kind: 'text' | 'voice'; parentId: string | null }
  | { type: 'callWebhook'; url: string; content: string };

export interface Automation {
  id: string;
  name: string;
  enabled: boolean;
  trigger: AutomationTrigger;
  conditions: AutomationCondition[];
  actions: AutomationAction[];
  /** Seconds before the same automation may run again for the same member. */
  cooldownSec: number;
  createdBy: string | null;
  createdAt: number;
}

export interface AutomationsSettings {
  automations: Automation[];
}

export const DEFAULT_AUTOMATIONS_SETTINGS: AutomationsSettings = { automations: [] };

const SNOWFLAKE = /^\d{17,20}$/;
export const AUTOMATION_ID_PATTERN = /^[a-z0-9]{4,12}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** What each trigger provides. Actions and conditions that need more are refused when the automation is saved. */
export const TRIGGER_CONTEXT: Record<AutomationTriggerType, { member: boolean; memberActions: boolean; channel: boolean; level: boolean }> = {
  memberJoin: { member: true, memberActions: true, channel: false, level: false },
  memberLeave: { member: true, memberActions: false, channel: false, level: false },
  keyword: { member: true, memberActions: true, channel: true, level: false },
  reactionAdd: { member: true, memberActions: true, channel: true, level: false },
  roleAdd: { member: true, memberActions: true, channel: false, level: false },
  schedule: { member: false, memberActions: false, channel: false, level: false },
  levelUp: { member: true, memberActions: true, channel: false, level: true },
};

export type AutomationIssue =
  | 'name'
  | 'id'
  | 'trigger'
  | 'keywords'
  | 'emoji'
  | 'role_id'
  | 'schedule'
  | 'level'
  | 'conditions_limit'
  | 'condition'
  | 'condition_needs_channel'
  | 'actions_empty'
  | 'actions_limit'
  | 'action'
  | 'action_needs_member'
  | 'action_needs_channel'
  | 'webhook_url'
  | 'cooldown';

const isId = (v: unknown): v is string => typeof v === 'string' && SNOWFLAKE.test(v);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

/** Checks one automation the way the dashboard and `/automation` need: returns every problem found (empty means fine). */
export function validateAutomation(a: Automation): AutomationIssue[] {
  const L = AUTOMATION_LIMITS;
  const issues = new Set<AutomationIssue>();
  if (typeof a.name !== 'string' || a.name.trim().length < 1 || a.name.length > L.nameMax) issues.add('name');
  if (typeof a.id !== 'string' || !AUTOMATION_ID_PATTERN.test(a.id)) issues.add('id');
  if (!isInt(a.cooldownSec, 0, L.cooldownMaxSec)) issues.add('cooldown');
  const tr = a.trigger;
  if (!isObj(tr) || !(AUTOMATION_TRIGGERS as readonly string[]).includes(tr.type)) {
    issues.add('trigger');
    return [...issues];
  }
  if (tr.type === 'keyword') {
    if (!Array.isArray(tr.keywords) || tr.keywords.length < 1 || tr.keywords.length > L.keywordsMax || tr.keywords.some((k) => typeof k !== 'string' || k.trim().length < 1 || k.length > L.keywordMax) || (tr.match !== 'word' && tr.match !== 'contains')) issues.add('keywords');
  } else if (tr.type === 'reactionAdd') {
    if (typeof tr.emoji !== 'string' || tr.emoji.length < 1 || tr.emoji.length > L.emojiMax || (tr.messageId !== null && !isId(tr.messageId))) issues.add('emoji');
  } else if (tr.type === 'roleAdd') {
    if (!isId(tr.roleId)) issues.add('role_id');
  } else if (tr.type === 'schedule') {
    if (!validSchedule(tr.schedule)) issues.add('schedule');
  } else if (tr.type === 'levelUp') {
    if (tr.level !== null && !isInt(tr.level, 1, 1000)) issues.add('level');
  }
  const ctx = TRIGGER_CONTEXT[tr.type];

  if (!Array.isArray(a.conditions) || a.conditions.length > L.conditionsMax) issues.add('conditions_limit');
  for (const c of Array.isArray(a.conditions) ? a.conditions : []) {
    if (!isObj(c)) {
      issues.add('condition');
      continue;
    }
    if (c.type === 'role') {
      if ((c.mode !== 'has' && c.mode !== 'lacks') || !Array.isArray(c.roleIds) || c.roleIds.length < 1 || c.roleIds.length > L.idsPerConditionMax || !c.roleIds.every(isId)) issues.add('condition');
      if (!ctx.member) issues.add('condition');
    } else if (c.type === 'channel') {
      if ((c.mode !== 'in' && c.mode !== 'notIn') || !Array.isArray(c.channelIds) || c.channelIds.length < 1 || c.channelIds.length > L.idsPerConditionMax || !c.channelIds.every(isId)) issues.add('condition');
      if (!ctx.channel) issues.add('condition_needs_channel');
    } else if (c.type === 'accountAge') {
      const okMin = c.minDays === null || isInt(c.minDays, 0, 36_500);
      const okMax = c.maxDays === null || isInt(c.maxDays, 0, 36_500);
      if (!okMin || !okMax || (c.minDays === null && c.maxDays === null) || (c.minDays !== null && c.maxDays !== null && c.minDays > c.maxDays)) issues.add('condition');
      if (!ctx.member) issues.add('condition');
    } else if (c.type === 'level') {
      const okMin = c.min === null || isInt(c.min, 0, 1000);
      const okMax = c.max === null || isInt(c.max, 0, 1000);
      if (!okMin || !okMax || (c.min === null && c.max === null) || (c.min !== null && c.max !== null && c.min > c.max)) issues.add('condition');
      if (!ctx.member) issues.add('condition');
    } else issues.add('condition');
  }

  // A switched-off automation may still be a draft with no action yet; switching it on needs one.
  if (!Array.isArray(a.actions) || (a.enabled && a.actions.length < 1)) issues.add('actions_empty');
  else if (a.actions.length > L.actionsMax) issues.add('actions_limit');
  for (const x of Array.isArray(a.actions) ? a.actions : []) {
    if (!isObj(x)) {
      issues.add('action');
      continue;
    }
    switch (x.type) {
      case 'sendMessage': {
        const okText = typeof x.content === 'string' && x.content.trim().length >= 1 && x.content.length <= L.contentMax;
        if (!okText || (x.target !== 'channel' && x.target !== 'dm') || typeof x.embed !== 'boolean' || (x.channelId !== null && !isId(x.channelId))) issues.add('action');
        if (x.target === 'dm' && !ctx.memberActions) issues.add('action_needs_member');
        if (x.target === 'channel' && x.channelId === null && !ctx.channel) issues.add('action_needs_channel');
        break;
      }
      case 'addRole':
      case 'removeRole':
        if (!isId(x.roleId)) issues.add('action');
        if (!ctx.memberActions) issues.add('action_needs_member');
        break;
      case 'timeout':
        if (!isInt(x.minutes, 1, L.timeoutMaxMinutes)) issues.add('action');
        if (!ctx.memberActions) issues.add('action_needs_member');
        break;
      case 'createChannel':
        if (typeof x.name !== 'string' || x.name.trim().length < 1 || x.name.length > L.channelNameMax || (x.kind !== 'text' && x.kind !== 'voice') || (x.parentId !== null && !isId(x.parentId))) issues.add('action');
        break;
      case 'callWebhook':
        if (typeof x.content !== 'string' || x.content.length > L.contentMax) issues.add('action');
        if (typeof x.url !== 'string' || !isSafeWebhookUrl(x.url)) issues.add('webhook_url');
        break;
      default:
        issues.add('action');
    }
  }
  return [...issues];
}

/** Stored automations the way the zod schema reads them, but never throws: invalid ones are left out (the stored data is not touched). */
export function normalizeAutomations(raw: unknown): Automation[] {
  const list = isObj(raw) && Array.isArray(raw.automations) ? raw.automations : [];
  const seen = new Set<string>();
  const out: Automation[] = [];
  for (const item of list.slice(0, 200)) {
    if (!isObj(item)) continue;
    const a = { enabled: true, conditions: [], cooldownSec: AUTOMATION_LIMITS.defaultCooldownSec, createdBy: null, createdAt: 0, ...item } as unknown as Automation;
    if (validateAutomation(a).length > 0 || seen.has(a.id)) continue;
    seen.add(a.id);
    out.push(a);
  }
  return out;
}

export function newAutomationId(random: () => number = Math.random): string {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  let id = '';
  for (let i = 0; i < 6; i++) id += chars[Math.floor(random() * chars.length)];
  return id;
}

// ---------- keywords ----------

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Case-insensitive. `word` needs the keyword to stand on its own (letters and digits on both sides do not count). */
export function compileKeywordMatcher(keywords: readonly string[], match: 'word' | 'contains'): (text: string) => string | null {
  const list = keywords.map((k) => k.trim().toLowerCase()).filter(Boolean);
  const res = list.map((k) => (match === 'word' ? new RegExp(`(?<![\\p{L}\\p{N}_])${escapeRe(k)}(?![\\p{L}\\p{N}_])`, 'u') : null));
  return (text: string): string | null => {
    const hay = text.toLowerCase();
    for (let i = 0; i < list.length; i++) {
      const re = res[i];
      if (re ? re.test(hay) : hay.includes(list[i]!)) return list[i]!;
    }
    return null;
  };
}

// ---------- conditions ----------

export interface ConditionFacts {
  roleIds: readonly string[];
  channelId: string | null;
  /** Account creation time, ms. */
  accountCreatedAt: number | null;
  /** `null` when unknown (no XP data yet): level conditions then fail. */
  level: number | null;
  now: number;
}

export function evaluateConditions(conditions: readonly AutomationCondition[], f: ConditionFacts): { ok: true } | { ok: false; failed: AutomationConditionType } {
  for (const c of conditions) {
    let ok = true;
    if (c.type === 'role') {
      const has = c.roleIds.some((r) => f.roleIds.includes(r));
      ok = c.mode === 'has' ? has : !has;
    } else if (c.type === 'channel') {
      const inside = f.channelId !== null && c.channelIds.includes(f.channelId);
      ok = c.mode === 'in' ? inside : f.channelId !== null && !inside;
    } else if (c.type === 'accountAge') {
      if (f.accountCreatedAt === null) ok = false;
      else {
        const days = (f.now - f.accountCreatedAt) / 86_400_000;
        ok = (c.minDays === null || days >= c.minDays) && (c.maxDays === null || days <= c.maxDays);
      }
    } else {
      ok = f.level !== null && (c.min === null || f.level >= c.min) && (c.max === null || f.level <= c.max);
    }
    if (!ok) return { ok: false, failed: c.type };
  }
  return { ok: true };
}

// ---------- templates ----------

export interface TemplateVars {
  userId?: string | null;
  userName?: string | null;
  server?: string | null;
  channelId?: string | null;
  level?: number | null;
  keyword?: string | null;
  roleId?: string | null;
}

/** `{user}` `{user.name}` `{user.id}` `{server}` `{channel}` `{level}` `{keyword}` `{role}`. Unknown names stay as written. */
export function renderTemplate(template: string, v: TemplateVars, maxLength: number = AUTOMATION_LIMITS.contentMax): string {
  const map: Record<string, string | null | undefined> = {
    user: v.userId ? `<@${v.userId}>` : null,
    'user.name': v.userName,
    'user.id': v.userId,
    server: v.server,
    channel: v.channelId ? `<#${v.channelId}>` : null,
    level: v.level === null || v.level === undefined ? null : String(v.level),
    keyword: v.keyword,
    role: v.roleId ? `<@&${v.roleId}>` : null,
  };
  const out = template.replace(/\{([a-z.]+)\}/g, (whole, name: string) => map[name] ?? (name in map ? '' : whole));
  return neutralizeMassMentions(out).slice(0, maxLength);
}

/** A zero-width space after the @ stops @everyone and @here from ever pinging, whatever the message allowed_mentions say. */
export function neutralizeMassMentions(text: string): string {
  return text.replace(/@(everyone|here)/gi, '@\u200b$1');
}

// ---------- schedule ----------

export function validSchedule(s: unknown): s is AutomationSchedule {
  if (!isObj(s)) return false;
  if (s.kind === 'interval') return isInt(s.everyMinutes, AUTOMATION_LIMITS.minIntervalMinutes, AUTOMATION_LIMITS.maxIntervalMinutes);
  if (s.kind === 'daily') return typeof s.time === 'string' && TIME.test(s.time) && typeof s.timezone === 'string' && isTimeZone(s.timezone);
  return false;
}

export function isTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function zoneOffsetMs(tz: string, at: number): number {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(at));
  const get = (t: string): number => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second')) - Math.floor(at / 1000) * 1000;
}

/** First run strictly after `after` (ms). Interval schedules count from `after`; daily schedules fire at HH:MM in the given time zone. */
export function nextRun(schedule: AutomationSchedule, after: number): number {
  if (schedule.kind === 'interval') return after + schedule.everyMinutes * 60_000;
  const [h, m] = schedule.time.split(':').map(Number) as [number, number];
  const offsetNow = zoneOffsetMs(schedule.timezone, after);
  const local = new Date(after + offsetNow);
  for (let add = 0; add <= 2; add++) {
    const guess = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + add, h, m, 0);
    // The offset at the candidate moment (it can differ from now around a daylight-saving change).
    const candidate = guess - zoneOffsetMs(schedule.timezone, guess - offsetNow);
    if (candidate > after) return candidate;
  }
  return after + 86_400_000;
}

// ---------- webhook safety ----------

/** Syntax check only: https, a real host name, the default port, no credentials. The bot also checks the resolved addresses before connecting. */
export function isSafeWebhookUrl(raw: string): boolean {
  if (raw.length > AUTOMATION_LIMITS.urlMax) return false;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== 'https:' || u.username || u.password || (u.port !== '' && u.port !== '443')) return false;
  const host = u.hostname.toLowerCase();
  if (!host.includes('.') || host.startsWith('[') || /^[\d.]+$/.test(host)) return false; // no IP literals
  if (/(^|\.)(localhost|local|internal|intranet|lan|home|corp|localdomain)$/.test(host)) return false;
  return true;
}

/** True for addresses a webhook must never reach: loopback, private, link-local, carrier-grade NAT, multicast, documentation, IPv4-mapped IPv6 of those. */
export function isPrivateAddress(ip: string): boolean {
  const addr = ip.toLowerCase();
  if (addr.includes(':')) {
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(addr);
    if (mapped) return isPrivateAddress(mapped[1]!);
    return addr === '::' || addr === '::1' || /^f[cd]/.test(addr) || /^fe[89ab]/.test(addr) || addr.startsWith('ff') || addr.startsWith('2001:db8');
  }
  const p = addr.split('.').map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = p as [number, number, number, number];
  return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
}
