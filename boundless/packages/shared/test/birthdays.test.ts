import { describe, expect, it } from 'vitest';
import {
  LB_LIMITS,
  ageTurning,
  birthdayProblem,
  candidateDays,
  celebrationDay,
  clampPage,
  daysUntilBirthday,
  isBirthdayToday,
  localDate,
  normalizeBirthdaysConfig,
  normalizeSlug,
  parseInviteUrl,
  renderBirthdayMessage,
  slugProblem,
} from '../src';

const utc = (y: number, m: number, d: number, h = 12, min = 0): number => Date.UTC(y, m - 1, d, h, min);

describe('leaderboard slug and invite rules', () => {
  it('normalizes only case and outer spaces', () => {
    expect(normalizeSlug('  My-Server ')).toBe('my-server');
  });
  it('accepts good slugs', () => {
    for (const s of ['my-server', 'abc', 'a1-b2-c3', 'x'.repeat(32)]) expect(slugProblem(s)).toBeNull();
  });
  it('rejects bad length, format, numeric and reserved slugs', () => {
    expect(slugProblem('ab')).toBe('length');
    expect(slugProblem('a'.repeat(33))).toBe('length');
    for (const s of ['My-Server', 'my_server', '-abc', 'abc-', 'a--b', 'a b', 'café']) expect(slugProblem(s)).toBe('format');
    expect(slugProblem('123456789012345678')).toBe('numeric');
    expect(slugProblem('id')).toBe('length'); // too short to claim, so never reaches the reserved list
    for (const s of ['admin', 'leaderboard', 'api', 'premium', 'boundless-fans', 'my-boundless']) expect(slugProblem(s)).toBe('reserved');
  });
  it('turns invite codes and links into one canonical link and refuses everything else', () => {
    expect(parseInviteUrl('abc123')).toBe('https://discord.gg/abc123');
    expect(parseInviteUrl('https://discord.gg/abc123')).toBe('https://discord.gg/abc123');
    expect(parseInviteUrl('discord.com/invite/AbC-9?event=1')).toBe('https://discord.gg/AbC-9');
    expect(parseInviteUrl('https://discordapp.com/invite/xyz/')).toBe('https://discord.gg/xyz');
    for (const bad of ['https://evil.com/discord.gg/abc', 'javascript:alert(1)', 'a', 'https://discord.gg/abc/def', '', 'http://discord.gg.evil.com/abc']) expect(parseInviteUrl(bad)).toBeNull();
  });
  it('clamps pages', () => {
    expect(clampPage(0)).toBe(1);
    expect(clampPage(-5)).toBe(1);
    expect(clampPage(2.9)).toBe(2);
    expect(clampPage(Number.NaN)).toBe(1);
    expect(clampPage(10_000)).toBe(LB_LIMITS.maxPage);
  });
});

describe('birthday dates', () => {
  it('validates the date, the year and the time zone', () => {
    expect(birthdayProblem(13, 1, null, 'UTC', 2025)).toBe('month');
    expect(birthdayProblem(4, 31, null, 'UTC', 2025)).toBe('day');
    expect(birthdayProblem(2, 30, null, 'UTC', 2025)).toBe('day');
    expect(birthdayProblem(2, 29, null, 'UTC', 2025)).toBeNull();
    expect(birthdayProblem(2, 29, 2001, 'UTC', 2025)).toBe('day');
    expect(birthdayProblem(2, 29, 2000, 'UTC', 2025)).toBeNull();
    expect(birthdayProblem(5, 5, 1800, 'UTC', 2025)).toBe('year');
    expect(birthdayProblem(5, 5, 2026, 'UTC', 2025)).toBe('year');
    expect(birthdayProblem(5, 5, 1990, 'Mars/Base', 2025)).toBe('timezone');
    expect(birthdayProblem(5, 5, 1990, 'Europe/Paris', 2025)).toBeNull();
  });
  it('moves 29 February to the 28th in years without one', () => {
    expect(celebrationDay(2, 29, 2023)).toEqual({ month: 2, day: 28 });
    expect(celebrationDay(2, 29, 2024)).toEqual({ month: 2, day: 29 });
    expect(celebrationDay(3, 1, 2023)).toEqual({ month: 3, day: 1 });
  });
  it('uses the member time zone to decide "today"', () => {
    const now = utc(2025, 6, 10, 23, 30); // 11 June 08:30 in Tokyo, 10 June 16:30 in Los Angeles
    expect(localDate(now, 'Asia/Tokyo')).toEqual({ year: 2025, month: 6, day: 11 });
    expect(isBirthdayToday({ month: 6, day: 11 }, 'Asia/Tokyo', now)).toBe(true);
    expect(isBirthdayToday({ month: 6, day: 11 }, 'UTC', now)).toBe(false);
    expect(isBirthdayToday({ month: 6, day: 10 }, 'America/Los_Angeles', now)).toBe(true);
    expect(isBirthdayToday({ month: 6, day: 10 }, 'Asia/Tokyo', now)).toBe(false);
  });
  it('celebrates 29 February on the 28th in a common year and on the 29th in a leap year', () => {
    expect(isBirthdayToday({ month: 2, day: 29 }, 'UTC', utc(2025, 2, 28))).toBe(true);
    expect(isBirthdayToday({ month: 2, day: 29 }, 'UTC', utc(2025, 3, 1))).toBe(false);
    expect(isBirthdayToday({ month: 2, day: 29 }, 'UTC', utc(2024, 2, 29))).toBe(true);
    expect(isBirthdayToday({ month: 2, day: 29 }, 'UTC', utc(2024, 2, 28))).toBe(false);
  });
  it('candidate days cover every time zone on Earth', () => {
    const zones = ['Pacific/Kiritimati', 'Pacific/Pago_Pago', 'Asia/Kolkata', 'America/New_York', 'Pacific/Chatham', 'UTC'];
    for (const now of [utc(2025, 6, 10, 0, 1), utc(2025, 6, 10, 23, 59), utc(2025, 2, 28, 5), utc(2025, 12, 31, 23), utc(2024, 2, 29, 1)]) {
      const days = candidateDays(now);
      expect(days.length).toBeLessThan(5);
      for (const z of zones) {
        const l = localDate(now, z);
        expect(days.some((d) => d.month === l.month && d.day === l.day)).toBe(true);
      }
    }
    expect(candidateDays(utc(2025, 2, 28)).some((d) => d.month === 2 && d.day === 29)).toBe(true);
  });
  it('counts days until the next celebration', () => {
    const now = utc(2025, 6, 10);
    expect(daysUntilBirthday({ month: 6, day: 10 }, 'UTC', now)).toBe(0);
    expect(daysUntilBirthday({ month: 6, day: 11 }, 'UTC', now)).toBe(1);
    expect(daysUntilBirthday({ month: 6, day: 9 }, 'UTC', now)).toBe(364);
    expect(daysUntilBirthday({ month: 2, day: 29 }, 'UTC', utc(2025, 3, 1))).toBe(364);
  });
  it('shows an age only when a year is stored and not hidden', () => {
    expect(ageTurning(2000, false, 2025)).toBe(25);
    expect(ageTurning(2000, true, 2025)).toBeNull();
    expect(ageTurning(null, false, 2025)).toBeNull();
  });
});

describe('birthday message and config', () => {
  it('fills the variables and never pings everyone', () => {
    const out = renderBirthdayMessage('Hi {user}, welcome to {server}! {date} {age} @everyone @here', { userId: '123456789012345678', server: 'Home', age: null, date: 'June 11' });
    expect(out).toContain('<@123456789012345678>');
    expect(out).toContain('Home');
    expect(out).toContain('June 11');
    expect(out).not.toContain('@everyone');
    expect(out).not.toContain('@here');
    expect(renderBirthdayMessage('{age}', { userId: '1', server: 's', age: 30, date: 'd' })).toBe('30');
  });
  it('has safe defaults and falls back on bad input', () => {
    const d = normalizeBirthdaysConfig(undefined);
    expect(d.channelId).toBeNull();
    expect(d.roleId).toBeNull();
    expect(d.allowYear).toBe(true);
    expect(d.message).toContain('{user}');
    expect(normalizeBirthdaysConfig({ channelId: 'not-an-id' }).channelId).toBeNull();
    expect(normalizeBirthdaysConfig({ channelId: '123456789012345678' }).channelId).toBe('123456789012345678');
  });
});
