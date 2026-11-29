import { describe, expect, it } from 'vitest';
import { EMPTY_STATS, addStats, normalizeInviteSettings, planJoin, planLeave, planRewardChanges, resolveJoinSource, validateRewards, type InviteMemberRecord, type InviteSnap, type InviteStats } from '../src/invites';

const snap = (code: string, uses: number, extra: Partial<InviteSnap> = {}): InviteSnap => ({ code, uses, maxUses: 0, inviterId: '100000000000000002', ...extra });
const map = (...s: InviteSnap[]): Map<string, InviteSnap> => new Map(s.map((x) => [x.code, x]));

describe('resolveJoinSource', () => {
  it('picks the invite whose uses went up', () => {
    const r = resolveJoinSource(map(snap('a', 1), snap('b', 4)), map(snap('a', 1), snap('b', 5)));
    expect(r.source).toEqual({ kind: 'invite', code: 'b', inviterId: '100000000000000002' });
    expect(r.ambiguous).toBe(false);
  });
  it('finds a brand new invite used once, and an invite used up and deleted', () => {
    expect(resolveJoinSource(map(), map(snap('new', 1))).source).toMatchObject({ code: 'new' });
    expect(resolveJoinSource(map(snap('last', 4, { maxUses: 5 })), map()).source).toMatchObject({ code: 'last' });
    expect(resolveJoinSource(map(snap('gone', 1, { maxUses: 0 })), map()).source.kind).toBe('unknown');
  });
  it('claims one use per call, so a burst is accounted for one join at a time', () => {
    let before = map(snap('a', 0), snap('b', 0));
    const after = map(snap('a', 2), snap('b', 1));
    const seen: string[] = [];
    for (let i = 0; i < 3; i++) {
      const r = resolveJoinSource(before, after);
      if (r.source.kind === 'invite') seen.push(r.source.code);
      before = r.next;
    }
    expect(seen.sort()).toEqual(['a', 'a', 'b']);
    expect(resolveJoinSource(before, after).source.kind).toBe('unknown');
  });
  it('falls back to the vanity link, and flags ambiguity', () => {
    expect(resolveJoinSource(map(snap('a', 1)), map(snap('a', 1)), { before: 10, after: 11 })).toMatchObject({ source: { kind: 'vanity' }, vanityUses: 11 });
    expect(resolveJoinSource(map(snap('a', 1), snap('b', 1)), map(snap('a', 2), snap('b', 2))).ambiguous).toBe(true);
  });
});

const NOW = 1_700_000_000_000;
const DAY = 86_400_000;
const join = (over: Partial<Parameters<typeof planJoin>[1]> = {}) => ({ memberId: '100000000000000009', inviterId: '100000000000000002', code: 'a', accountCreatedAt: NOW - 100 * DAY, now: NOW, ...over });
const settings = { fakeAccountDays: 3, fakeLeaveMinutes: 10 };

/** Applies changes the way the store does, to check the counts stay right over a whole story. */
function story(steps: Array<(rec: InviteMemberRecord | null) => ReturnType<typeof planJoin>>): { stats: InviteStats; rec: InviteMemberRecord | null } {
  let rec: InviteMemberRecord | null = null;
  let stats = { ...EMPTY_STATS };
  for (const step of steps) {
    const c = step(rec);
    if (!c) continue;
    rec = c.record;
    stats = addStats(stats, c.delta);
  }
  return { stats, rec };
}

describe('join, leave and rejoin counting', () => {
  it('counts a normal join, then a leave', () => {
    const { stats } = story([() => planJoin(null, join(), settings), (r) => planLeave(r, NOW + 3 * DAY, settings)]);
    expect(stats).toEqual({ joins: 1, fake: 0, left: 1, rejoins: 0, total: 0 });
  });
  it('counts a young account as fake and a quick leave as fake', () => {
    expect(planJoin(null, join({ accountCreatedAt: NOW - DAY }), settings)!.delta).toMatchObject({ joins: 1, fake: 1, total: 0 });
    const { stats } = story([() => planJoin(null, join(), settings), (r) => planLeave(r, NOW + 5 * 60_000, settings)]);
    expect(stats).toEqual({ joins: 1, fake: 1, left: 0, rejoins: 0, total: 0 });
  });
  it('a rejoin goes back to the first inviter without a second join', () => {
    const { stats, rec } = story([() => planJoin(null, join(), settings), (r) => planLeave(r, NOW + 2 * DAY, settings), (r) => planJoin(r, join({ inviterId: '100000000000000077', now: NOW + 3 * DAY }), settings)]);
    expect(stats).toEqual({ joins: 1, fake: 0, left: 0, rejoins: 1, total: 1 });
    expect(rec!.inviterId).toBe('100000000000000002');
  });
  it('a quick leave after a rejoin is a plain leave, and total always equals joins - fake - left', () => {
    const { stats } = story([() => planJoin(null, join(), settings), (r) => planLeave(r, NOW + 2 * DAY, settings), (r) => planJoin(r, join({ now: NOW + 3 * DAY }), settings), (r) => planLeave(r, NOW + 3 * DAY + 60_000, settings)]);
    expect(stats).toEqual({ joins: 1, fake: 0, left: 1, rejoins: 1, total: 0 });
    expect(stats.total).toBe(stats.joins - stats.fake - stats.left);
  });
  it('ignores a repeated join or leave event', () => {
    const c = planJoin(null, join(), settings)!;
    expect(planJoin(c.record, join(), settings)).toBeNull();
    expect(planLeave(null, NOW, settings)).toBeNull();
    expect(planLeave({ ...c.record, present: false }, NOW, settings)).toBeNull();
  });
  it('turns the fake rules off with 0', () => {
    expect(planJoin(null, join({ accountCreatedAt: NOW }), { fakeAccountDays: 0 })!.delta.fake).toBe(0);
    expect(planLeave(planJoin(null, join(), settings)!.record, NOW + 1000, { fakeLeaveMinutes: 0 })!.delta).toMatchObject({ left: 1, fake: 0 });
  });
});

describe('rewards', () => {
  const rewards = [{ invites: 5, roleId: '100000000000000031' }, { invites: 10, roleId: '100000000000000032' }];
  it('hands out only the counts that were crossed', () => {
    expect(planRewardChanges(rewards, 4, 5, false)).toEqual({ add: ['100000000000000031'], remove: [] });
    expect(planRewardChanges(rewards, 5, 6, false)).toEqual({ add: [], remove: [] });
    expect(planRewardChanges(rewards, 4, 11, false).add).toHaveLength(2);
  });
  it('takes a role back only when asked to', () => {
    expect(planRewardChanges(rewards, 10, 9, false).remove).toEqual([]);
    expect(planRewardChanges(rewards, 10, 9, true).remove).toEqual(['100000000000000032']);
  });
  it('validates and normalizes', () => {
    expect(validateRewards(rewards)).toBe(true);
    expect(validateRewards([...rewards, rewards[0]!])).toBe(false);
    expect(normalizeInviteSettings({ fakeAccountDays: 99, rewards: [{ invites: 0, roleId: 'x' }, rewards[0]] }).fakeAccountDays).toBe(3);
    expect(normalizeInviteSettings({ rewards: [{ invites: 0, roleId: 'x' }, rewards[0]] }).rewards).toEqual([rewards[0]]);
  });
});
