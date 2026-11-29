import { describe, expect, it } from 'vitest';
import {
  GIVEAWAY_LIMITS, NO_REQUIREMENTS, checkEligibility, cleanPrize, giveawayEnterId, hasRequirements, newGiveawayId, normalizeGiveawaysConfig,
  normalizeRequirements, parseGiveawayComponentId, snowflakeTime, validateGiveaway, type EntryFacts, type GiveawayRequirements,
} from '../src';

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 5, 1);
const U = '200000000000000001';
const HOST = '200000000000000009';
const ROLE = '300000000000000001';
const settings = { hostCanWin: false, minAccountAgeDays: 0 };
const facts = (over: Partial<EntryFacts> = {}): EntryFacts => ({ userId: U, isBot: false, roleIds: [], accountCreatedAt: NOW - 400 * DAY, joinedAt: NOW - 100 * DAY, level: 0, invites: 0, ...over });
const check = (r: Partial<GiveawayRequirements>, f: Partial<EntryFacts> = {}, s = settings) => checkEligibility({ requirements: { ...NO_REQUIREMENTS, ...r }, settings: s, hostId: HOST, facts: facts(f), now: NOW });

describe('checkEligibility', () => {
  it('lets anyone in when nothing is required', () => {
    expect(check({})).toEqual([]);
  });

  it('refuses bots and the host (unless the server allows the host)', () => {
    expect(check({}, { isBot: true })).toEqual([{ kind: 'bot' }]);
    expect(check({}, { userId: HOST })).toEqual([{ kind: 'host' }]);
    expect(check({}, { userId: HOST }, { ...settings, hostCanWin: true })).toEqual([]);
  });

  it('reports every unmet requirement with the numbers', () => {
    const unmet = check({ roleId: ROLE, minLevel: 5, minInvites: 3, minAccountAgeDays: 500, minServerDays: 200 }, { level: 2, invites: 1 });
    expect(unmet.map((u) => u.kind).sort()).toEqual(['account_age', 'invites', 'level', 'role', 'server_days']);
    expect(unmet.find((u) => u.kind === 'level')).toEqual({ kind: 'level', need: 5, have: 2 });
    expect(check({ roleId: ROLE, minLevel: 5 }, { roleIds: [ROLE], level: 5 })).toEqual([]);
  });

  it('uses the larger of the giveaway and the server-wide account age', () => {
    const young = { accountCreatedAt: NOW - 10 * DAY };
    expect(check({ minAccountAgeDays: 5 }, young)).toEqual([]);
    expect(check({ minAccountAgeDays: 5 }, young, { ...settings, minAccountAgeDays: 30 })).toEqual([{ kind: 'account_age', need: 30, have: 10 }]);
  });

  it('treats an unknown join date as zero days in the server', () => {
    expect(check({ minServerDays: 1 }, { joinedAt: null })).toEqual([{ kind: 'server_days', need: 1, have: 0 }]);
  });
});

describe('rules and helpers', () => {
  it('validates the draft', () => {
    expect(validateGiveaway({ prize: 'Nitro', winners: 1, requirements: NO_REQUIREMENTS })).toEqual([]);
    expect(validateGiveaway({ prize: '  ', winners: 0, requirements: { ...NO_REQUIREMENTS, minLevel: 99999 } }).sort()).toEqual(['level', 'prize', 'winners']);
    expect(validateGiveaway({ prize: 'x', winners: GIVEAWAY_LIMITS.winnersMax + 1, requirements: NO_REQUIREMENTS })).toEqual(['winners']);
  });

  it('cleans the prize and falls back to safe stored values', () => {
    expect(cleanPrize('  a\n\tb   c\u0000 ')).toBe('a b c');
    expect(cleanPrize('x'.repeat(500)).length).toBe(GIVEAWAY_LIMITS.prizeMax);
    expect(normalizeRequirements({ roleId: 'nope', minLevel: -3, minInvites: 'x', minServerDays: 5 })).toEqual({ ...NO_REQUIREMENTS, minServerDays: 5 });
    expect(hasRequirements(NO_REQUIREMENTS)).toBe(false);
    expect(normalizeGiveawaysConfig({ dmWinners: 'yes' })).toEqual({ dmWinners: true, hostCanWin: false, minAccountAgeDays: 0 });
  });

  it('makes ids and parses only its own button ids', () => {
    const id = newGiveawayId();
    expect(id).toMatch(/^[a-z0-9]{8}$/);
    expect(parseGiveawayComponentId(giveawayEnterId(id))).toEqual({ giveawayId: id });
    expect(parseGiveawayComponentId('poll:vote:1')).toBeNull();
    expect(parseGiveawayComponentId('gw:e:../etc')).toBeNull();
  });

  it('reads the account creation time from the id', () => {
    expect(snowflakeTime('175928847299117063')).toBe(1_462_015_105_796);
  });
});
