import { describe, expect, it } from 'vitest';
import {
  GIVEAWAY_LIMITS, NO_FACTS, NO_REQUIREMENTS, DEFAULT_GIVEAWAY_OPTIONS, canCreateGiveaways, canManageGiveaways, checkEligibility, counterPeriods, entryWeight, messageCounts, normalizeOptions, weightedTicket, GiveawayOptionsSchema, GiveawaysConfigSchema, cleanPrize, giveawayEnterId, hasRequirements, newGiveawayId, normalizeGiveawaysConfig,
  normalizeRequirements, parseGiveawayComponentId, snowflakeTime, validateGiveaway, type EntryFacts, type GiveawayRequirements,
} from '../src';

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 5, 1);
const U = '200000000000000001';
const HOST = '200000000000000009';
const ROLE = '300000000000000001';
const settings = { hostCanWin: false, minAccountAgeDays: 0 };
const facts = (over: Partial<EntryFacts> = {}): EntryFacts => ({ userId: U, isBot: false, roleIds: [], accountCreatedAt: NOW - 400 * DAY, joinedAt: NOW - 100 * DAY, ...NO_FACTS, ...over });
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
    const unmet = check({ roleIds: [ROLE], minLevel: 5, minInvites: 3, minAccountAgeDays: 500, minServerDays: 200 }, { level: 2, invites: 1 });
    expect(unmet.map((u) => u.kind).sort()).toEqual(['account_age', 'invites', 'level', 'role', 'server_days']);
    expect(unmet.find((u) => u.kind === 'level')).toEqual({ kind: 'level', need: 5, have: 2 });
    expect(check({ roleIds: [ROLE], minLevel: 5 }, { roleIds: [ROLE], level: 5 })).toEqual([]);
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
    expect(normalizeRequirements({ roleId: 'nope', roleIds: 'x', minLevel: -3, minInvites: 'x', minServerDays: 5 })).toEqual({ ...NO_REQUIREMENTS, minServerDays: 5 });
    expect(hasRequirements(NO_REQUIREMENTS)).toBe(false);
    expect(normalizeGiveawaysConfig({ dmWinners: 'yes' })).toEqual(GiveawaysConfigSchema.parse({}));
  });

  it('makes ids and parses only its own button ids', () => {
    const id = newGiveawayId();
    expect(id).toMatch(/^[a-z0-9]{8}$/);
    expect(parseGiveawayComponentId(giveawayEnterId(id))).toEqual({ giveawayId: id, action: 'enter', extra: null });
    expect(parseGiveawayComponentId('poll:vote:1')).toBeNull();
    expect(parseGiveawayComponentId('gw:e:../etc')).toBeNull();
  });

  it('reads the account creation time from the id', () => {
    expect(snowflakeTime('175928847299117063')).toBe(1_462_015_105_796);
  });
});

describe('the full requirement set', () => {
  it('checks messages, voice, votes, boosts and the server tag', () => {
    const unmet = check({ dailyMessages: 5, weeklyMessages: 5, monthlyMessages: 5, totalMessages: 5, voiceMinutes: 30, votes: 2, minBoosts: 1, requireServerTag: true }, { messages: { daily: 5, weekly: 1, monthly: 9, total: 4 }, voiceMinutes: 10 });
    expect(unmet.map((u) => (u.kind === 'messages' ? `messages:${u.period}` : u.kind)).sort()).toEqual(['boosts', 'messages:total', 'messages:weekly', 'server_tag', 'voice', 'votes']);
    expect(check({ minBoosts: 1, requireServerTag: true, votes: 1 }, { boosting: true, hasServerTag: true, votes: 1 })).toEqual([]);
  });

  it('needs every required role', () => {
    const R2 = '300000000000000002';
    expect(check({ roleIds: [ROLE, R2] }, { roleIds: [ROLE] })).toEqual([{ kind: 'role', roleId: R2 }]);
  });

  it('blacklisted roles never enter, even with a bypass role', () => {
    const B = '300000000000000005';
    expect(check({ blacklistedRoleIds: [B], bypassRoleIds: [ROLE] }, { roleIds: [B, ROLE] })).toEqual([{ kind: 'blacklisted' }]);
  });

  it('lets a bypass role skip the requirements but not the server-wide account age', () => {
    const req = { bypassRoleIds: [ROLE], minLevel: 50, dailyMessages: 100 };
    expect(check(req, { roleIds: [ROLE] })).toEqual([]);
    expect(check(req, { roleIds: [ROLE], accountCreatedAt: NOW - 3 * DAY }, { ...settings, minAccountAgeDays: 30 })).toEqual([{ kind: 'account_age', need: 30, have: 3 }]);
  });

  it('keeps the old single role id readable', () => {
    expect(normalizeRequirements({ roleId: ROLE }).roleIds).toEqual([ROLE]);
  });

  it('validates the participant rules', () => {
    const o = { ...DEFAULT_GIVEAWAY_OPTIONS, minParticipants: 10, maxParticipants: 5 };
    expect(validateGiveaway({ prize: 'x', winners: 1, requirements: NO_REQUIREMENTS, options: o })).toContain('participants');
    expect(validateGiveaway({ prize: 'x', winners: 5, requirements: NO_REQUIREMENTS, options: { ...DEFAULT_GIVEAWAY_OPTIONS, maxParticipants: 3 } })).toContain('participants');
  });
});

describe('options and extra entries', () => {
  it('starts from sensible defaults and keeps valid fields when one is bad', () => {
    expect(DEFAULT_GIVEAWAY_OPTIONS.emoji).toBe('\u{1F389}');
    expect(DEFAULT_GIVEAWAY_OPTIONS.embed.color).toBe('#338ac4');
    expect(DEFAULT_GIVEAWAY_OPTIONS.embed.endColor).toBe('#f04747');
    const out = normalizeOptions({ winnerRoleIds: [ROLE], embed: { color: 'red' }, claimMs: 1 });
    expect(out.winnerRoleIds).toEqual([ROLE]);
    expect(out.embed.color).toBe('#338ac4');
    expect(out.claimMs).toBeNull();
  });

  it('only accepts https images and real emoji', () => {
    expect(GiveawayOptionsSchema.safeParse({ embed: { imageUrl: 'http://x.com/a.png' } }).success).toBe(false);
    expect(GiveawayOptionsSchema.safeParse({ embed: { imageUrl: 'https://x.com/a.png' } }).success).toBe(true);
    expect(GiveawayOptionsSchema.safeParse({ emoji: 'abc' }).success).toBe(false);
    expect(GiveawayOptionsSchema.safeParse({ emoji: '<:party:123456789012345678>' }).success).toBe(true);
  });

  it('gives the highest role, or all roles when stacking', () => {
    const o = { extraEntries: [{ roleId: ROLE, entries: 3 }, { roleId: '300000000000000002', entries: 5 }], stackEntries: false };
    expect(entryWeight(o, [])).toBe(1);
    expect(entryWeight(o, [ROLE, '300000000000000002'])).toBe(5);
    expect(entryWeight({ ...o, stackEntries: true }, [ROLE, '300000000000000002'])).toBe(8);
  });

  it('draws a member with more entries more often', () => {
    let seed = 7;
    const rand = (): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed; };
    let heavy = 0;
    for (let i = 0; i < 4000; i++) if (weightedTicket(4, rand) < weightedTicket(1, rand)) heavy += 1;
    expect(heavy / 4000).toBeGreaterThan(0.7);
    expect(heavy / 4000).toBeLessThan(0.9);
  });
});

describe('creator and manager roles, message counter', () => {
  const cfg = { creatorRoleIds: [ROLE], managerRoleIds: ['300000000000000002'] };
  it('lets Manage Server, creators and managers create, and only managers and Manage Server manage', () => {
    expect(canCreateGiveaways(cfg, { manageGuild: false, roleIds: [] })).toBe(false);
    expect(canCreateGiveaways(cfg, { manageGuild: false, roleIds: [ROLE] })).toBe(true);
    expect(canCreateGiveaways(cfg, { manageGuild: true, roleIds: [] })).toBe(true);
    expect(canManageGiveaways(cfg, { manageGuild: false, roleIds: [ROLE] })).toBe(false);
    expect(canManageGiveaways(cfg, { manageGuild: false, roleIds: ['300000000000000002'] })).toBe(true);
  });

  it('counts a message by characters and words, a custom emoji as one character', () => {
    expect(messageCounts('hi', { minChars: 0, minWords: 0 })).toBe(true);
    expect(messageCounts('h i', { minChars: 3, minWords: 0 })).toBe(false);
    expect(messageCounts('<:a:123456789012345678>', { minChars: 1, minWords: 0 })).toBe(true);
    expect(messageCounts('one two', { minChars: 0, minWords: 3 })).toBe(false);
  });

  it('checks the counter settings', () => {
    const base = { messageCounter: { enabled: true } };
    expect(GiveawaysConfigSchema.safeParse({ messageCounter: { cooldownSec: 3 } }).success).toBe(false);
    expect(GiveawaysConfigSchema.safeParse({ messageCounter: { cooldownSec: 5 } }).success).toBe(true);
    expect(GiveawaysConfigSchema.safeParse({ messageCounter: { roles: [{ messages: 75, roleIds: [ROLE] }] } }).success).toBe(false);
    expect(GiveawaysConfigSchema.safeParse({ ...base, messageCounter: { roles: [{ messages: 100, roleIds: [ROLE] }] } }).success).toBe(true);
    expect(GiveawaysConfigSchema.safeParse({ creatorRoleIds: Array.from({ length: 6 }, () => ROLE) }).success).toBe(false);
  });

  it('keys the day, the week starting Monday and the month', () => {
    expect(counterPeriods(Date.UTC(2026, 11, 19, 15))).toEqual({ day: '2026-12-19', week: '2026-12-14', month: '2026-12-01' });
  });
});
