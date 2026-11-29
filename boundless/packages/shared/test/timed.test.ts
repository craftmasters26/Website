import { describe, expect, it } from 'vitest';
import {
  checkFrequency,
  nextAfterRun,
  nextCronRun,
  nextScheduleRun,
  normalizeTimedMessages,
  parseCron,
  parseSchedule,
  validateTimedContent,
  zonedTimeToUtc,
  localParts,
  TIMED_LIMITS,
} from '../src/timed';

const iso = (ms: number | null): string | null => (ms === null ? null : new Date(ms).toISOString());
const NOW = Date.UTC(2026, 10, 17, 12, 0, 0); // Tue 17 Nov 2026 12:00 UTC

describe('cron parsing', () => {
  it('accepts lists, ranges, steps and names', () => {
    expect(parseCron('*/15 9-17 * * mon-fri')?.minutes).toEqual([0, 15, 30, 45]);
    expect(parseCron('0 9 1,15 jan,jul *')?.months).toEqual([1, 7]);
    expect(parseCron('0 0 * * 7')?.weekdays).toEqual([0]);
  });
  it('rejects bad expressions', () => {
    for (const bad of ['', '* * * *', '60 * * * *', '* 24 * * *', '*/0 * * * *', '5-1 * * * *', '* * 32 * *', '* * * 13 *', 'a b c d e']) expect(parseCron(bad)).toBeNull();
  });
});

describe('next run and time zones', () => {
  it('daily 09:00 in Paris is 08:00 UTC in winter and 07:00 UTC in summer', () => {
    const spec = parseCron('0 9 * * *')!;
    expect(iso(nextCronRun(spec, 'Europe/Paris', Date.UTC(2026, 0, 10, 12, 0)))).toBe('2026-01-11T08:00:00.000Z');
    expect(iso(nextCronRun(spec, 'Europe/Paris', Date.UTC(2026, 6, 10, 12, 0)))).toBe('2026-07-11T07:00:00.000Z');
  });
  it('is strictly after the given moment', () => {
    const spec = parseCron('0 12 * * *')!;
    expect(iso(nextCronRun(spec, 'UTC', NOW))).toBe('2026-11-18T12:00:00.000Z');
  });
  it('skips a time that does not exist (spring-forward gap) and keeps the next day', () => {
    // 2026-03-29 02:30 does not exist in Paris.
    expect(zonedTimeToUtc('Europe/Paris', 2026, 3, 29, 2, 30)).toBeNull();
    const spec = parseCron('30 2 * * *')!;
    expect(iso(nextCronRun(spec, 'Europe/Paris', Date.UTC(2026, 2, 28, 12, 0)))).toBe('2026-03-30T00:30:00.000Z');
  });
  it('day-of-month and weekday: either may match when both are given', () => {
    const spec = parseCron('0 8 13 * fri')!; // the 13th or any Friday
    expect(iso(nextCronRun(spec, 'UTC', NOW))).toBe('2026-11-20T08:00:00.000Z'); // Friday 20th comes before 13 Dec
  });
  it('finds a leap day years ahead', () => {
    expect(iso(nextCronRun(parseCron('0 0 29 2 *')!, 'UTC', NOW))).toBe('2028-02-29T00:00:00.000Z');
  });
  it('localParts reads the wall clock of a zone', () => {
    const p = localParts('Asia/Tokyo', Date.UTC(2026, 10, 17, 20, 30));
    expect([p.year, p.month, p.day, p.hour, p.minute, p.weekday]).toEqual([2026, 11, 18, 5, 30, 3]);
  });
});

describe('schedule text', () => {
  it('reads every, daily, weekly, monthly and cron forms', () => {
    expect(parseSchedule('every 30m', 'UTC', NOW)).toEqual({ ok: true, schedule: { kind: 'interval', everyMinutes: 30 } });
    expect(parseSchedule('Every 2 hours', 'UTC', NOW)).toEqual({ ok: true, schedule: { kind: 'interval', everyMinutes: 120 } });
    expect(parseSchedule('daily 9:05', 'UTC', NOW)).toEqual({ ok: true, schedule: { kind: 'cron', expr: '5 9 * * *' } });
    expect(parseSchedule('weekly Monday 18:30', 'UTC', NOW)).toEqual({ ok: true, schedule: { kind: 'cron', expr: '30 18 * * 1' } });
    expect(parseSchedule('monthly 15 12:00', 'UTC', NOW)).toEqual({ ok: true, schedule: { kind: 'cron', expr: '0 12 15 * *' } });
    expect(parseSchedule('cron 0 9 * * 1-5', 'UTC', NOW)).toEqual({ ok: true, schedule: { kind: 'cron', expr: '0 9 * * 1-5' } });
    expect(parseSchedule('0 9 * * 1-5', 'UTC', NOW)).toEqual({ ok: true, schedule: { kind: 'cron', expr: '0 9 * * 1-5' } });
  });
  it('reads a one-time date in the chosen zone', () => {
    const r = parseSchedule('once 2026-12-24 18:00', 'America/New_York', NOW);
    expect(r.ok && r.schedule.kind === 'once' ? iso(r.schedule.at) : null).toBe('2026-12-24T23:00:00.000Z');
  });
  it('refuses too frequent, past, too far and unreadable schedules', () => {
    expect(parseSchedule('every 1m', 'UTC', NOW)).toEqual({ ok: false, issue: 'interval' });
    expect(parseSchedule('every 99d', 'UTC', NOW)).toEqual({ ok: false, issue: 'interval' });
    expect(parseSchedule('cron */2 * * * *', 'UTC', NOW)).toEqual({ ok: false, issue: 'too_frequent' });
    expect(parseSchedule('once 2026-11-01 10:00', 'UTC', NOW)).toEqual({ ok: false, issue: 'past' });
    expect(parseSchedule('once 2030-01-01 10:00', 'UTC', NOW)).toEqual({ ok: false, issue: 'far' });
    expect(parseSchedule('once 2026-02-30 10:00', 'UTC', NOW)).toEqual({ ok: false, issue: 'format' });
    expect(parseSchedule('whenever', 'UTC', NOW)).toEqual({ ok: false, issue: 'format' });
    expect(parseSchedule('cron 99 * * * *', 'UTC', NOW)).toEqual({ ok: false, issue: 'cron' });
  });
  it('allows exactly the minimum interval', () => {
    expect(checkFrequency({ kind: 'interval', everyMinutes: TIMED_LIMITS.minIntervalMinutes }, 'UTC', NOW)).toBeNull();
  });
});

describe('rescheduling', () => {
  it('interval keeps its rhythm and never bursts after a late tick', () => {
    const s = { kind: 'interval', everyMinutes: 10 } as const;
    expect(nextAfterRun(s, 'UTC', NOW, NOW + 1_000)).toBe(NOW + 600_000);
    expect(nextAfterRun(s, 'UTC', NOW, NOW + 35 * 60_000)).toBe(NOW + 40 * 60_000); // 3 runs missed, one next run, no catch-up burst
  });
  it('once has no next run after it has passed', () => {
    expect(nextScheduleRun({ kind: 'once', at: NOW + 5 }, 'UTC', NOW)).toBe(NOW + 5);
    expect(nextAfterRun({ kind: 'once', at: NOW }, 'UTC', NOW, NOW + 1)).toBeNull();
  });
});

describe('stored messages', () => {
  const good = { id: 'abc123', channelId: '100000000000000021', content: 'Hello', style: 'text', title: null, schedule: { kind: 'interval', everyMinutes: 60 }, timezone: 'UTC', paused: false, roleId: null, createdBy: '100000000000000001', createdAt: 1 };
  it('keeps valid messages and drops broken ones without throwing', () => {
    const list = normalizeTimedMessages({ messages: [good, { ...good, id: 'x' }, { ...good, id: 'def456', timezone: 'Mars/Base' }, { ...good, id: 'ghi789', schedule: { kind: 'cron', expr: 'nope' } }, null, 5] });
    expect(list.map((m) => m.id)).toEqual(['abc123']);
    expect(normalizeTimedMessages(undefined)).toEqual([]);
  });
  it('checks content length by style', () => {
    expect(validateTimedContent('text', 'a'.repeat(2001), null)).toEqual(['content']);
    expect(validateTimedContent('embed', 'a'.repeat(2001), null)).toEqual([]);
    expect(validateTimedContent('text', '  ', null)).toEqual(['content']);
    expect(validateTimedContent('embed', 'ok', 'x'.repeat(257))).toEqual(['title']);
  });
});
