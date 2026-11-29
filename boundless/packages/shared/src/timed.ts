import { isTimeZone, neutralizeMassMentions } from './automations';

/**
 * Timed messages (Phase 7 item 7): scheduled and recurring messages with time zones. Pure rules only: a small 5-field cron parser,
 * the next-run calculation (daylight-saving aware), a friendly schedule parser (`every 30m`, `daily 09:00`, `weekly mon 18:30`,
 * `once 2026-12-24 18:00`, `cron 0 9 * * 1-5`) and validation, so the bot, the dashboard (15C) and the ChangeRequest processor (10C) agree.
 */
export const TIMED_LIMITS = {
  contentMax: 2000,
  embedDescriptionMax: 4000,
  titleMax: 256,
  scheduleTextMax: 100,
  /** A message can repeat at most this often. */
  minIntervalMinutes: 5,
  maxIntervalMinutes: 30 * 1440,
  /** A one-time message can be planned at most this far ahead. */
  onceMaxAheadMs: 366 * 86_400_000,
  /** A run that is later than this (the bot was down) is skipped instead of posted late. */
  graceMs: 15 * 60_000,
  /** An entry nobody served for this long is dropped from the schedule (the bot left that server). */
  staleMs: 24 * 3_600_000,
  tickMs: 15_000,
  perTick: 200,
  /** After this many failed posts in a row the message is paused. */
  failuresBeforePause: 5,
} as const;

export const TIMED_STYLES = ['text', 'embed'] as const;
export type TimedStyle = (typeof TIMED_STYLES)[number];

export type TimedSchedule = { kind: 'interval'; everyMinutes: number } | { kind: 'cron'; expr: string } | { kind: 'once'; at: number };

export interface TimedMessage {
  id: string;
  channelId: string;
  content: string;
  style: TimedStyle;
  /** Embed title (style `embed` only). */
  title: string | null;
  schedule: TimedSchedule;
  /** IANA time zone the cron and `once` times are read in, for example `Europe/Paris`. */
  timezone: string;
  paused: boolean;
  /** A role mentioned above the message (the only mention that is ever allowed). */
  roleId: string | null;
  createdBy: string;
  createdAt: number;
}

// ---------------------------------------------------------------- time zones

const formatters = new Map<string, Intl.DateTimeFormat>();
function formatter(tz: string): Intl.DateTimeFormat {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    formatters.set(tz, f);
  }
  return f;
}

export interface LocalParts {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number;
  minute: number;
  /** 0 = Sunday */
  weekday: number;
}

/** The wall-clock fields of a moment in a time zone. */
export function localParts(tz: string, at: number): LocalParts {
  const parts = formatter(tz).formatToParts(new Date(at));
  const get = (t: string): number => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const year = get('year');
  const month = get('month');
  const day = get('day');
  return { year, month, day, hour: get('hour') % 24, minute: get('minute'), weekday: new Date(Date.UTC(year, month - 1, day)).getUTCDay() };
}

function offsetMs(tz: string, at: number): number {
  const p = localParts(tz, at);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, 0) - Math.floor(at / 60_000) * 60_000;
}

/** The moment when the wall clock of `tz` shows this date and time, or null when that time does not exist (a daylight-saving gap). */
export function zonedTimeToUtc(tz: string, year: number, month: number, day: number, hour: number, minute: number): number | null {
  const guess = Date.UTC(year, month - 1, day, hour, minute, 0);
  let candidate = guess - offsetMs(tz, guess);
  candidate = guess - offsetMs(tz, candidate); // the offset at the candidate moment (it can differ from the one at the guess)
  const back = localParts(tz, candidate);
  return back.year === year && back.month === month && back.day === day && back.hour === hour && back.minute === minute ? candidate : null;
}

// ---------------------------------------------------------------- cron

export interface CronSpec {
  minutes: number[];
  hours: number[];
  days: number[];
  months: number[];
  weekdays: number[];
  /** True when the field was `*` (standard cron: when both day fields are restricted, either may match). */
  anyDay: boolean;
  anyWeekday: boolean;
}

const MONTH_NAMES = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAY_NAMES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

function parseField(text: string, min: number, max: number, names?: string[], nameBase = 0): number[] | null {
  const out = new Set<number>();
  const value = (s: string): number | null => {
    if (/^\d+$/.test(s)) return Number(s);
    const i = names?.indexOf(s.toLowerCase()) ?? -1;
    return i >= 0 ? i + nameBase : null;
  };
  for (const part of text.split(',')) {
    if (part === '') return null;
    const [range, stepText, extra] = part.split('/');
    if (extra !== undefined) return null;
    const step = stepText === undefined ? 1 : /^\d+$/.test(stepText) ? Number(stepText) : 0;
    if (step < 1) return null;
    let lo: number | null;
    let hi: number | null;
    if (range === '*') {
      lo = min;
      hi = max;
    } else if (range !== undefined && range.includes('-')) {
      const [a, b, c] = range.split('-');
      if (c !== undefined || a === undefined || b === undefined) return null;
      lo = value(a);
      hi = value(b);
    } else {
      lo = range === undefined ? null : value(range);
      hi = stepText === undefined ? lo : max;
    }
    if (lo === null || hi === null || lo < min || hi > max || lo > hi) return null;
    for (let v = lo; v <= hi; v += step) out.add(v);
  }
  return [...out].sort((a, b) => a - b);
}

/** Parses a standard 5-field cron expression (minute hour day-of-month month day-of-week). Lists, ranges, steps and month/day names work. Null when invalid. */
export function parseCron(expr: string): CronSpec | null {
  const f = expr.trim().split(/\s+/);
  if (f.length !== 5) return null;
  const [mi, h, d, mo, w] = f as [string, string, string, string, string];
  const minutes = parseField(mi, 0, 59);
  const hours = parseField(h, 0, 23);
  const days = parseField(d, 1, 31);
  const months = parseField(mo, 1, 12, MONTH_NAMES, 1);
  const weekRaw = parseField(w, 0, 7, DAY_NAMES, 0);
  if (!minutes || !hours || !days || !months || !weekRaw) return null;
  const weekdays = [...new Set(weekRaw.map((x) => x % 7))].sort((a, b) => a - b);
  return { minutes, hours, days, months, weekdays, anyDay: d.startsWith('*'), anyWeekday: w.startsWith('*') };
}

function dayMatches(spec: CronSpec, year: number, month: number, day: number): boolean {
  if (!spec.months.includes(month)) return false;
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const dom = spec.days.includes(day);
  const dow = spec.weekdays.includes(weekday);
  if (!spec.anyDay && !spec.anyWeekday) return dom || dow;
  return dom && dow;
}

/** The first moment strictly after `after` (ms) that matches the cron in the time zone, or null when none exists within about 8 years. */
export function nextCronRun(spec: CronSpec, tz: string, after: number): number | null {
  const start = localParts(tz, after);
  for (let add = 0; add < 3000; add++) {
    const date = new Date(Date.UTC(start.year, start.month - 1, start.day + add));
    const y = date.getUTCFullYear();
    const mo = date.getUTCMonth() + 1;
    const d = date.getUTCDate();
    if (!dayMatches(spec, y, mo, d)) continue;
    for (const h of spec.hours) {
      for (const mi of spec.minutes) {
        const at = zonedTimeToUtc(tz, y, mo, d, h, mi);
        if (at !== null && at > after) return at;
      }
    }
  }
  return null;
}

// ---------------------------------------------------------------- schedules

/** First run strictly after `after`. `once` gives its time only while it is still ahead. Null when there is no next run. */
export function nextScheduleRun(schedule: TimedSchedule, tz: string, after: number): number | null {
  if (schedule.kind === 'interval') return after + schedule.everyMinutes * 60_000;
  if (schedule.kind === 'once') return schedule.at > after ? schedule.at : null;
  const spec = parseCron(schedule.expr);
  return spec ? nextCronRun(spec, tz, after) : null;
}

/** The run after the one that was due at `dueAt`, counted from `now` so a late tick never causes a burst. Interval schedules keep their rhythm. */
export function nextAfterRun(schedule: TimedSchedule, tz: string, dueAt: number, now: number): number | null {
  if (schedule.kind === 'interval') {
    const step = schedule.everyMinutes * 60_000;
    const behind = Math.max(0, now - dueAt);
    return dueAt + (Math.floor(behind / step) + 1) * step;
  }
  return nextScheduleRun(schedule, tz, Math.max(now, dueAt));
}

export type ScheduleIssue = 'format' | 'cron' | 'interval' | 'too_frequent' | 'past' | 'far';
export type ParsedSchedule = { ok: true; schedule: TimedSchedule } | { ok: false; issue: ScheduleIssue };

const UNIT_MINUTES: Record<string, number> = { m: 1, min: 1, mins: 1, minute: 1, minutes: 1, h: 60, hr: 60, hrs: 60, hour: 60, hours: 60, d: 1440, day: 1440, days: 1440 };
const TIME = /^([01]?\d|2[0-3]):([0-5]\d)$/;

/** Checks the schedule is not more frequent than allowed (looks at the next few runs). */
export function checkFrequency(schedule: TimedSchedule, tz: string, now: number): ScheduleIssue | null {
  if (schedule.kind === 'interval') {
    return schedule.everyMinutes < TIMED_LIMITS.minIntervalMinutes || schedule.everyMinutes > TIMED_LIMITS.maxIntervalMinutes ? 'interval' : null;
  }
  if (schedule.kind === 'once') {
    if (schedule.at <= now) return 'past';
    return schedule.at - now > TIMED_LIMITS.onceMaxAheadMs ? 'far' : null;
  }
  const spec = parseCron(schedule.expr);
  if (!spec) return 'cron';
  let at: number | null = nextCronRun(spec, tz, now);
  if (at === null) return 'cron';
  for (let i = 0; i < 12; i++) {
    const next = nextCronRun(spec, tz, at);
    if (next === null) return null;
    if (next - at < TIMED_LIMITS.minIntervalMinutes * 60_000) return 'too_frequent';
    at = next;
  }
  return null;
}

/**
 * Reads what a member typed. Accepted: `every 30m` / `every 2h` / `every 1d`, `daily 09:00`, `weekly mon 18:30`, `monthly 15 12:00`,
 * `once 2026-12-24 18:00` (read in `tz`) and `cron 0 9 * * 1-5` (or just the 5 fields).
 */
export function parseSchedule(text: string, tz: string, now: number): ParsedSchedule {
  const raw = text.trim().replace(/\s+/g, ' ');
  if (raw.length === 0 || raw.length > TIMED_LIMITS.scheduleTextMax) return { ok: false, issue: 'format' };
  const lower = raw.toLowerCase();
  let schedule: TimedSchedule | null = null;

  let m = /^every (\d{1,5}) ?([a-z]+)$/.exec(lower);
  if (m && UNIT_MINUTES[m[2] as string] !== undefined) schedule = { kind: 'interval', everyMinutes: Number(m[1]) * (UNIT_MINUTES[m[2] as string] as number) };
  else if ((m = /^daily (\d{1,2}:\d{2})$/.exec(lower)) && TIME.test(m[1] as string)) {
    const [h, mi] = (m[1] as string).split(':').map(Number) as [number, number];
    schedule = { kind: 'cron', expr: `${mi} ${h} * * *` };
  } else if ((m = /^weekly ([a-z]{3,9}) (\d{1,2}:\d{2})$/.exec(lower)) && TIME.test(m[2] as string)) {
    const day = DAY_NAMES.indexOf((m[1] as string).slice(0, 3));
    if (day < 0) return { ok: false, issue: 'format' };
    const [h, mi] = (m[2] as string).split(':').map(Number) as [number, number];
    schedule = { kind: 'cron', expr: `${mi} ${h} * * ${day}` };
  } else if ((m = /^monthly (\d{1,2}) (\d{1,2}:\d{2})$/.exec(lower)) && TIME.test(m[2] as string)) {
    const day = Number(m[1]);
    if (day < 1 || day > 31) return { ok: false, issue: 'format' };
    const [h, mi] = (m[2] as string).split(':').map(Number) as [number, number];
    schedule = { kind: 'cron', expr: `${mi} ${h} ${day} * *` };
  } else if ((m = /^once (\d{4})-(\d{2})-(\d{2}) (\d{1,2}):(\d{2})$/.exec(lower))) {
    const [y, mo, d, h, mi] = m.slice(1).map(Number) as [number, number, number, number, number];
    const at = h <= 23 && mi <= 59 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31 ? zonedTimeToUtc(tz, y, mo, d, h, mi) : null;
    const back = at === null ? null : localParts(tz, at);
    if (at === null || !back || back.month !== mo || back.day !== d) return { ok: false, issue: 'format' };
    schedule = { kind: 'once', at };
  } else if (lower.startsWith('cron ') || raw.split(' ').length === 5) {
    const expr = lower.startsWith('cron ') ? raw.slice(5).trim() : raw;
    if (!parseCron(expr)) return { ok: false, issue: 'cron' };
    schedule = { kind: 'cron', expr };
  }
  if (!schedule) return { ok: false, issue: 'format' };
  const issue = checkFrequency(schedule, tz, now);
  return issue ? { ok: false, issue } : { ok: true, schedule };
}

/** A short human description, for lists (English; the bot adds localized words around it). */
export function describeSchedule(s: TimedSchedule): string {
  if (s.kind === 'interval') return s.everyMinutes % 1440 === 0 ? `every ${s.everyMinutes / 1440}d` : s.everyMinutes % 60 === 0 ? `every ${s.everyMinutes / 60}h` : `every ${s.everyMinutes}m`;
  if (s.kind === 'cron') return `cron ${s.expr}`;
  return `once ${new Date(s.at).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

// ---------------------------------------------------------------- messages

export type TimedIssue = 'content' | 'title' | 'timezone' | 'style' | 'channel' | 'role';
const isSnowflake = (v: unknown): v is string => typeof v === 'string' && /^\d{15,25}$/.test(v);
export const TIMED_ID = /^[a-z0-9]{4,8}$/;

export function validateTimedContent(style: TimedStyle, content: string, title: string | null): TimedIssue[] {
  const issues: TimedIssue[] = [];
  const max = style === 'embed' ? TIMED_LIMITS.embedDescriptionMax : TIMED_LIMITS.contentMax;
  if (content.trim().length === 0 || [...content].length > max) issues.push('content');
  if (title !== null && [...title].length > TIMED_LIMITS.titleMax) issues.push('title');
  return issues;
}

/** What is actually posted: `@everyone` and `@here` are always defused (the allowed mentions of the post also block them). */
export function timedPostText(content: string): string {
  return neutralizeMassMentions(content);
}

export function newTimedId(random: () => number = Math.random): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  let id = '';
  for (let i = 0; i < 6; i++) id += alphabet[Math.floor(random() * alphabet.length) % alphabet.length];
  return id;
}

export function validTimedSchedule(s: unknown): s is TimedSchedule {
  if (!s || typeof s !== 'object') return false;
  const o = s as Record<string, unknown>;
  if (o.kind === 'interval') return typeof o.everyMinutes === 'number' && Number.isInteger(o.everyMinutes) && o.everyMinutes >= TIMED_LIMITS.minIntervalMinutes && o.everyMinutes <= TIMED_LIMITS.maxIntervalMinutes;
  if (o.kind === 'cron') return typeof o.expr === 'string' && parseCron(o.expr) !== null;
  if (o.kind === 'once') return typeof o.at === 'number' && Number.isFinite(o.at) && o.at > 0;
  return false;
}

export function rawTimedMessages(raw: unknown): unknown[] {
  const list = (raw as { messages?: unknown } | null | undefined)?.messages;
  return Array.isArray(list) ? list.filter((x) => !!x && typeof x === 'object') : [];
}

/** Reads the stored module config and keeps the messages that are still valid. Never throws. */
export function normalizeTimedMessages(raw: unknown): TimedMessage[] {
  const out: TimedMessage[] = [];
  for (const e of rawTimedMessages(raw) as Array<Record<string, unknown>>) {
    const style = TIMED_STYLES.includes(e.style as TimedStyle) ? (e.style as TimedStyle) : 'text';
    const title = typeof e.title === 'string' ? e.title : null;
    if (typeof e.id !== 'string' || !TIMED_ID.test(e.id) || !isSnowflake(e.channelId) || typeof e.content !== 'string') continue;
    if (validateTimedContent(style, e.content, title).length > 0 || !validTimedSchedule(e.schedule)) continue;
    if (typeof e.timezone !== 'string' || !isTimeZone(e.timezone)) continue;
    out.push({
      id: e.id,
      channelId: e.channelId,
      content: e.content,
      style,
      title,
      schedule: e.schedule,
      timezone: e.timezone,
      paused: e.paused === true,
      roleId: isSnowflake(e.roleId) ? e.roleId : null,
      createdBy: isSnowflake(e.createdBy) ? e.createdBy : '0',
      createdAt: typeof e.createdAt === 'number' ? e.createdAt : 0,
    });
  }
  return out;
}
