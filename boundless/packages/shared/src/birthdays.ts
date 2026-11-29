import { z } from 'zod';
import { isTimeZone, neutralizeMassMentions } from './automations';

/** Part 9B: birthday messages. Pure date math (time zones, 29 February) and the module config. */

export const BIRTHDAY_LIMITS = { messageMax: 500, roleHours: 24, listPage: 10, upcomingDays: 30, minYear: 1900 } as const;
export const DEFAULT_BIRTHDAY_MESSAGE = 'Happy birthday {user}! 🎂';

const snowflake = z.string().regex(/^\d{17,20}$/);

export const BirthdaysConfigSchema = z.object({
  /** Where the announcement goes. Without a channel nothing is announced (the role is still given). */
  channelId: snowflake.nullable().default(null),
  /** Given for 24 hours on the birthday. */
  roleId: snowflake.nullable().default(null),
  message: z.string().min(1).max(BIRTHDAY_LIMITS.messageMax).default(DEFAULT_BIRTHDAY_MESSAGE),
  /** When false, members can not store a birth year here. */
  allowYear: z.boolean().default(true),
});
export type BirthdaysConfig = z.infer<typeof BirthdaysConfigSchema>;

export function normalizeBirthdaysConfig(raw: unknown): BirthdaysConfig {
  const parsed = BirthdaysConfigSchema.safeParse(raw ?? {});
  return parsed.success ? parsed.data : BirthdaysConfigSchema.parse({});
}

export type BirthdayProblem = 'month' | 'day' | 'year' | 'timezone';

const DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
export const isLeapYear = (y: number): boolean => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/** Null when the date is real. 29 February is allowed (only with a leap birth year when a year is given). `thisYear` caps the year. */
export function birthdayProblem(month: number, day: number, year: number | null, timezone: string, thisYear: number): BirthdayProblem | null {
  if (!Number.isInteger(month) || month < 1 || month > 12) return 'month';
  if (!Number.isInteger(day) || day < 1 || day > (DAYS[month - 1] as number)) return 'day';
  if (year !== null) {
    if (!Number.isInteger(year) || year < BIRTHDAY_LIMITS.minYear || year > thisYear) return 'year';
    if (month === 2 && day === 29 && !isLeapYear(year)) return 'day';
  }
  if (!isTimeZone(timezone)) return 'timezone';
  return null;
}

export interface YMD {
  year: number;
  month: number;
  day: number;
}

const formatters = new Map<string, Intl.DateTimeFormat>();
/** The calendar date it is right now in a time zone. */
export function localDate(now: number, timezone: string): YMD {
  let f = formatters.get(timezone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: timezone, year: 'numeric', month: 'numeric', day: 'numeric' });
    formatters.set(timezone, f);
  }
  const parts = f.formatToParts(new Date(now));
  const get = (t: string): number => Number(parts.find((p) => p.type === t)?.value);
  return { year: get('year'), month: get('month'), day: get('day') };
}

/** The day a birthday is celebrated in a given year: 29 February becomes 28 February in years that have no 29th. */
export function celebrationDay(month: number, day: number, year: number): { month: number; day: number } {
  return month === 2 && day === 29 && !isLeapYear(year) ? { month: 2, day: 28 } : { month, day };
}

/** True when it is the member's birthday today, by the member's own time zone. */
export function isBirthdayToday(b: { month: number; day: number }, timezone: string, now: number): boolean {
  const l = localDate(now, timezone);
  const c = celebrationDay(b.month, b.day, l.year);
  return l.month === c.month && l.day === c.day;
}

/**
 * Month and day pairs worth reading from the database for one tick. Every time zone's "today" is the UTC day before, the UTC day
 * or the UTC day after, so these (plus 29 February when 28 February is among them) cover everyone. Fewer than 5 pairs.
 */
export function candidateDays(now: number): Array<{ month: number; day: number }> {
  const out = new Map<string, { month: number; day: number }>();
  for (const offset of [-1, 0, 1]) {
    const d = new Date(now + offset * 86_400_000);
    const p = { month: d.getUTCMonth() + 1, day: d.getUTCDate() };
    out.set(`${p.month}-${p.day}`, p);
  }
  if (out.has('2-28')) out.set('2-29', { month: 2, day: 29 });
  return [...out.values()];
}

/** Whole days from today (in the member's time zone) to the next celebration: 0 is today. */
export function daysUntilBirthday(b: { month: number; day: number }, timezone: string, now: number): number {
  const l = localDate(now, timezone);
  const today = Date.UTC(l.year, l.month - 1, l.day);
  for (const y of [l.year, l.year + 1]) {
    const c = celebrationDay(b.month, b.day, y);
    const at = Date.UTC(y, c.month - 1, c.day);
    if (at >= today) return Math.round((at - today) / 86_400_000);
  }
  return 365;
}

/** The age being reached this year, or null when no year is stored or the member hides it. */
export function ageTurning(year: number | null, hideYear: boolean, localYear: number): number | null {
  return year === null || hideYear ? null : localYear - year;
}

export function formatBirthdayDate(month: number, day: number, locale = 'en'): string {
  try {
    return new Intl.DateTimeFormat(locale, { month: 'long', day: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(2000, month - 1, day)));
  } catch {
    return `${day}/${month}`;
  }
}

/** Fills {user} (a mention), {server}, {age} (empty when unknown) and {date}. `@everyone` and `@here` never ping. */
export function renderBirthdayMessage(template: string, v: { userId: string; server: string; age: number | null; date: string }): string {
  const out = template
    .replaceAll('{user}', `<@${v.userId}>`)
    .replaceAll('{server}', v.server)
    .replaceAll('{age}', v.age === null ? '' : String(v.age))
    .replaceAll('{date}', v.date);
  return neutralizeMassMentions(out).slice(0, 2000);
}
