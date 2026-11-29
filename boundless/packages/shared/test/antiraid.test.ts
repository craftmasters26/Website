import { describe, expect, it } from 'vitest';
import {
  AntiRaidConfigSchema,
  DEFAULT_RAID_SETTINGS,
  LOCKDOWN_EVERYONE_STRIP,
  PERMISSION_BITS,
  analyzeJoins,
  attributeInvite,
  countBits,
  extendedEnd,
  flaggedUserIds,
  nameSkeleton,
  normalizeRaidSettings,
  parseLockdownState,
  planLockdown,
  resolveJoinThreshold,
  youngAccountVerdict,
  type JoinRecord,
  type LockdownState,
} from '../src';

const NOW = 1_700_000_000_000;
const rec = (i: number, over: Partial<JoinRecord> = {}): JoinRecord => ({
  userId: String(100 + i),
  username: ['alice', 'bobby', 'carol', 'dmitri', 'eleni', 'fatima', 'gustav'][i % 7]! + 'x'.repeat(i % 3),
  avatar: `av${i}`,
  createdAt: NOW - 90 * 86_400_000,
  joinedAt: NOW - i * 5_000,
  invite: null,
  ...over,
});
const opts = { minMembers: 4, windowSec: 60, now: NOW };

describe('settings', () => {
  it('falls back to defaults for garbage and clamps numbers', () => {
    expect(normalizeRaidSettings(null)).toEqual(DEFAULT_RAID_SETTINGS);
    const s = normalizeRaidSettings({ preset: 'wild', joinCount: 9999, lockdown: { cooldownMin: 1, maxMinutes: 30, timeoutMinutes: 'x' }, youngAccounts: { mode: 'always', minAgeHours: 0 } });
    expect(s.preset).toBe('balanced');
    expect(s.joinCount).toBe(100);
    expect(s.lockdown.cooldownMin).toBe(5);
    expect(s.lockdown.timeoutMinutes).toBe(60);
    expect(s.youngAccounts).toEqual({ mode: 'always', action: 'kick', minAgeHours: 1 });
  });
  it('a cooldown can never be longer than the hard limit', () => {
    expect(normalizeRaidSettings({ lockdown: { cooldownMin: 600, maxMinutes: 60 } }).lockdown.cooldownMin).toBe(60);
  });
  it('presets and overrides decide the join threshold', () => {
    expect(resolveJoinThreshold(normalizeRaidSettings({ preset: 'strict' }))).toEqual({ count: 4, windowSec: 10 });
    expect(resolveJoinThreshold(normalizeRaidSettings({ preset: 'light', joinCount: 20, joinWindowSec: 30 }))).toEqual({ count: 20, windowSec: 30 });
  });
  it('the zod schema accepts {} and matches the defaults, and refuses bad values', () => {
    const parsed = AntiRaidConfigSchema.parse({});
    expect(parsed).toEqual(DEFAULT_RAID_SETTINGS);
    expect(AntiRaidConfigSchema.safeParse({ joinCount: 1 }).success).toBe(false);
    expect(AntiRaidConfigSchema.safeParse({ lockdown: { verificationLevel: 'low' } }).success).toBe(false);
  });
});

describe('coordinated joins', () => {
  it('finds similar usernames, digits and look-alike symbols included', () => {
    const rs = ['raider1', 'raider2', 'r4ider3', 'RAIDER_4', 'someoneelse'].map((n, i) => rec(i, { username: n }));
    const f = analyzeJoins(rs, opts).find((x) => x.signal === 'similarNames');
    expect(f?.userIds).toHaveLength(4);
    expect(nameSkeleton('r4ider3')).toBe(nameSkeleton('raider'));
  });
  it('does not flag ordinary, different people', () => {
    const rs = [0, 1, 2, 3, 4, 5].map((i) => rec(i, { username: ['alice', 'bobby', 'carol', 'dmitri', 'eleni', 'fatima'][i]! }));
    expect(analyzeJoins(rs, opts)).toEqual([]);
  });
  it('finds the same avatar, the same invite and the same join second', () => {
    const rs = [0, 1, 2, 3].map((i) => rec(i, { username: ['aaaa', 'bbbb', 'cccc', 'dddd'][i]!, avatar: 'same', invite: 'abc', joinedAt: NOW - 3_000 + i * 100 }));
    const signals = analyzeJoins(rs, opts).map((f) => f.signal).sort();
    expect(signals).toEqual(['sameAvatar', 'sameInvite', 'sameSecond']);
  });
  it('default avatars only count when nearly everyone has one', () => {
    const mixed = [0, 1, 2, 3, 4, 5].map((i) => rec(i, { avatar: i < 4 ? null : `av${i}` }));
    expect(analyzeJoins(mixed, opts).some((f) => f.signal === 'defaultAvatars')).toBe(false);
    const all = [0, 1, 2, 3, 4].map((i) => rec(i, { avatar: i === 4 ? 'x' : null }));
    expect(analyzeJoins(all, opts).some((f) => f.signal === 'defaultAvatars')).toBe(true);
  });
  it('ignores joins outside the window and counts one account once', () => {
    const old = [0, 1, 2, 3].map((i) => rec(i, { avatar: 'same', joinedAt: NOW - 120_000 - i }));
    expect(analyzeJoins(old, opts)).toEqual([]);
    const twice = [rec(1, { avatar: 'same' }), rec(1, { avatar: 'same' }), rec(2, { avatar: 'same' }), rec(3, { avatar: 'same' })];
    expect(analyzeJoins(twice, opts)).toEqual([]);
    expect(flaggedUserIds([{ signal: 'sameAvatar', userIds: ['1', '2'], evidence: 'a' }, { signal: 'sameInvite', userIds: ['2', '3'], evidence: 'b' }])).toEqual(['1', '2', '3']);
  });
});

describe('invites, young accounts, lockdown plan', () => {
  it('attributes a join only when exactly one invite code moved', () => {
    expect(attributeInvite(new Map([['a', 1], ['b', 5]]), new Map([['a', 2], ['b', 5]]))).toBe('a');
    expect(attributeInvite(new Map([['a', 1], ['b', 5]]), new Map([['a', 2], ['b', 6]]))).toBeNull();
    expect(attributeInvite(new Map([['a', 1]]), new Map([['a', 1]]))).toBeNull();
    expect(attributeInvite(new Map([['once', 0]]), new Map())).toBe('once');
  });
  it('young accounts: off, only while locked, or always', () => {
    const young = NOW - 3_600_000;
    const s = (mode: 'off' | 'lockdown' | 'always') => ({ mode, action: 'kick' as const, minAgeHours: 24 });
    expect(youngAccountVerdict(s('off'), young, NOW, true)).toBe('allow');
    expect(youngAccountVerdict(s('lockdown'), young, NOW, false)).toBe('allow');
    expect(youngAccountVerdict(s('lockdown'), young, NOW, true)).toBe('kick');
    expect(youngAccountVerdict(s('always'), young, NOW, false)).toBe('kick');
    expect(youngAccountVerdict(s('always'), NOW - 30 * 86_400_000, NOW, true)).toBe('allow');
  });
  it('plans each lockdown step, or says why it is skipped', () => {
    const L = DEFAULT_RAID_SETTINGS.lockdown;
    const bot = { permissions: PERMISSION_BITS.manageGuild | PERMISSION_BITS.manageRoles, topPosition: 5 };
    const everyone = (1n << 0n) | (1n << 11n) | (1n << 17n); // invite, send messages, mention everyone
    const full = planLockdown(L, { bot, verificationLevel: 1, everyonePermissions: everyone });
    expect(full.verification).toEqual({ run: true, level: 3 });
    expect(full.invites).toEqual({ run: true });
    expect(full.everyone).toEqual({ run: true, strip: (1n << 0n) | (1n << 17n) }); // never Send Messages
    const none = planLockdown(L, { bot: { permissions: 0n, topPosition: 5 }, verificationLevel: 3, everyonePermissions: 1n << 11n });
    expect(none.verification).toEqual({ run: false, reason: 'missing_permission' });
    expect(none.invites).toEqual({ run: false, reason: 'missing_permission' });
    const already = planLockdown(L, { bot, verificationLevel: 4, everyonePermissions: 1n << 11n });
    expect(already.verification).toEqual({ run: false, reason: 'already_set' });
    expect(already.everyone).toEqual({ run: false, reason: 'nothing_to_remove' });
    const off = planLockdown({ ...L, raiseVerification: false, pauseInvites: false, restrictEveryone: false }, { bot, verificationLevel: 0, everyonePermissions: everyone });
    expect([off.verification, off.invites, off.everyone].every((p) => p.run === false)).toBe(true);
    expect((LOCKDOWN_EVERYONE_STRIP & (1n << 11n)) === 0n).toBe(true);
    expect(countBits(LOCKDOWN_EVERYONE_STRIP)).toBe(10);
  });
});

describe('lockdown state', () => {
  const state: LockdownState = { id: 'x', guildId: '1', trigger: 'wave', startedBy: null, startedAt: NOW, endsAt: NOW + 900_000, limitAt: NOW + 3_600_000, restore: { verificationLevel: 1, verificationRaisedTo: 3, everyoneStripped: '5', invitesPaused: true }, joins: 0, youngRemoved: 0, timedOut: 0, flagged: 0, signals: ['sameAvatar'] };
  it('extends by a full cooldown but never past the hard limit', () => {
    expect(extendedEnd(state, NOW + 800_000, 15)).toBe(NOW + 800_000 + 900_000);
    expect(extendedEnd(state, NOW + 3_500_000, 15)).toBe(NOW + 3_600_000);
    expect(extendedEnd(state, NOW, 5)).toBe(NOW + 900_000); // never shortens
  });
  it('round-trips through JSON and refuses damaged data', () => {
    expect(parseLockdownState(JSON.stringify(state))).toEqual(state);
    expect(parseLockdownState('{bad')).toBeNull();
    expect(parseLockdownState(JSON.stringify({ id: 'x' }))).toBeNull();
    expect(parseLockdownState(null)).toBeNull();
  });
});
