/**
 * Invite tracker (Phase 6 item 3). Pure rules: which invite a join used, how joins, leaves and rejoins change the counts, and which
 * reward roles a change earns or loses. The bot's engine only adds Discord and the database around these functions.
 *
 * Counting rules (total = joins - fake - left):
 * - A new member is credited to the invite's owner. A member who joins with a very young account counts as fake.
 * - A member who leaves very soon after their first join turns fake; any other leave counts as left.
 * - A member who comes back is a rejoin: the FIRST inviter keeps the credit (left goes down again, rejoins goes up), so leaving and
 *   rejoining through other links never farms invites.
 */
export const INVITE_LIMITS = {
  rewardsMax: 25,
  fakeAccountDaysMax: 30,
  fakeLeaveMinutesMax: 1440,
  /** Discord allows 1000 invites per server. */
  invitesMax: 1000,
  pageSize: 10,
  /** An invite that was used up and deleted can still claim a join for this long. */
  deletedGraceMs: 30_000,
} as const;

export interface InviteReward {
  /** Invites (total) needed. */
  invites: number;
  roleId: string;
}

export interface InviteSettings {
  /** Accounts younger than this many days count as fake. 0 turns it off. */
  fakeAccountDays: number;
  /** A first-time member who leaves within this many minutes turns fake. 0 turns it off. */
  fakeLeaveMinutes: number;
  rewards: InviteReward[];
  /** Take a reward role back when the inviter falls below its count. */
  revokeRewards: boolean;
}
export const DEFAULT_INVITE_SETTINGS: InviteSettings = { fakeAccountDays: 3, fakeLeaveMinutes: 10, rewards: [], revokeRewards: false };

export interface InviteSnap {
  code: string;
  uses: number;
  /** 0 means unlimited. */
  maxUses: number;
  inviterId: string | null;
}

export type JoinSource = { kind: 'invite'; code: string; inviterId: string | null } | { kind: 'vanity' } | { kind: 'unknown' };

export interface SourceResult {
  source: JoinSource;
  /** More than one invite could have been the one: the pick is the first by code. */
  ambiguous: boolean;
  /** What to remember afterwards. Only the one use that was claimed is counted; others stay pending for the next join. */
  next: Map<string, InviteSnap>;
  vanityUses: number | null;
}

/**
 * Compares the remembered invite uses with the uses now. The invite whose count went up is the one the new member used; an invite that
 * vanished on its last use counts too. Several joins close together show up as several candidates, and each call claims exactly one
 * (the rest stay in `next` as unclaimed), so a burst is accounted for one join at a time.
 */
export function resolveJoinSource(before: ReadonlyMap<string, InviteSnap>, after: ReadonlyMap<string, InviteSnap>, vanity: { before: number | null; after: number | null } | null = null): SourceResult {
  const candidates: Array<{ code: string; gone: boolean }> = [];
  for (const [code, a] of after) if (a.uses > (before.get(code)?.uses ?? 0)) candidates.push({ code, gone: false });
  for (const [code, b] of before) if (!after.has(code) && b.maxUses > 0 && b.uses + 1 >= b.maxUses) candidates.push({ code, gone: true });
  candidates.sort((x, y) => (x.code < y.code ? -1 : x.code > y.code ? 1 : 0));

  const next = new Map(after);
  for (const c of candidates) {
    const old = before.get(c.code);
    if (old) next.set(c.code, old);
    else next.set(c.code, { ...after.get(c.code)!, uses: 0 });
  }

  const chosen = candidates[0];
  if (chosen) {
    if (chosen.gone) next.delete(chosen.code);
    else {
      const cur = next.get(chosen.code)!;
      next.set(chosen.code, { ...cur, uses: cur.uses + 1 });
    }
    const snap = (after.get(chosen.code) ?? before.get(chosen.code))!;
    return { source: { kind: 'invite', code: chosen.code, inviterId: snap.inviterId }, ambiguous: candidates.length > 1, next, vanityUses: vanity?.after ?? null };
  }
  if (vanity && vanity.before !== null && vanity.after !== null && vanity.after > vanity.before) {
    return { source: { kind: 'vanity' }, ambiguous: false, next, vanityUses: vanity.before + 1 };
  }
  return { source: { kind: 'unknown' }, ambiguous: false, next, vanityUses: vanity?.after ?? null };
}

export interface InviteMemberRecord {
  memberId: string;
  inviterId: string;
  code: string;
  fake: boolean;
  present: boolean;
  /** True once the member has come back at least once. */
  rejoined: boolean;
  joinedAt: number;
  leftAt: number | null;
}

export interface InviteStats {
  joins: number;
  fake: number;
  left: number;
  rejoins: number;
  total: number;
}
export type CountDelta = InviteStats;
export const EMPTY_STATS: InviteStats = { joins: 0, fake: 0, left: 0, rejoins: 0, total: 0 };

export interface InviteChange {
  /** What the stored record must be like for the change to apply, so a repeated event changes nothing. */
  expect: 'new' | 'present' | 'absent';
  record: InviteMemberRecord;
  inviterId: string;
  delta: CountDelta;
}

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;

export interface JoinInput {
  memberId: string;
  inviterId: string;
  code: string;
  accountCreatedAt: number;
  now: number;
}

export function planJoin(existing: InviteMemberRecord | null, input: JoinInput, settings: Pick<InviteSettings, 'fakeAccountDays'>): InviteChange | null {
  if (existing?.present) return null;
  if (!existing) {
    const fake = settings.fakeAccountDays > 0 && input.now - input.accountCreatedAt < settings.fakeAccountDays * DAY_MS;
    return {
      expect: 'new',
      inviterId: input.inviterId,
      record: { memberId: input.memberId, inviterId: input.inviterId, code: input.code, fake, present: true, rejoined: false, joinedAt: input.now, leftAt: null },
      delta: { joins: 1, fake: fake ? 1 : 0, left: 0, rejoins: 0, total: fake ? 0 : 1 },
    };
  }
  return {
    expect: 'absent',
    inviterId: existing.inviterId,
    record: { ...existing, present: true, rejoined: true, joinedAt: input.now, leftAt: null },
    delta: { joins: 0, fake: 0, left: existing.fake ? 0 : -1, rejoins: 1, total: existing.fake ? 0 : 1 },
  };
}

export function planLeave(existing: InviteMemberRecord | null, now: number, settings: Pick<InviteSettings, 'fakeLeaveMinutes'>): InviteChange | null {
  if (!existing || !existing.present) return null;
  const quick = !existing.fake && !existing.rejoined && settings.fakeLeaveMinutes > 0 && now - existing.joinedAt < settings.fakeLeaveMinutes * MINUTE_MS;
  const record = { ...existing, present: false, leftAt: now, fake: existing.fake || quick };
  if (quick) return { expect: 'present', inviterId: existing.inviterId, record, delta: { joins: 0, fake: 1, left: 0, rejoins: 0, total: -1 } };
  if (existing.fake) return { expect: 'present', inviterId: existing.inviterId, record, delta: { ...EMPTY_STATS } };
  return { expect: 'present', inviterId: existing.inviterId, record, delta: { joins: 0, fake: 0, left: 1, rejoins: 0, total: -1 } };
}

export function addStats(a: InviteStats, d: CountDelta): InviteStats {
  return { joins: a.joins + d.joins, fake: a.fake + d.fake, left: a.left + d.left, rejoins: a.rejoins + d.rejoins, total: a.total + d.total };
}

/** Roles to hand out and to take back when the total moves from `from` to `to`. Only the counts that were crossed are touched. */
export function planRewardChanges(rewards: readonly InviteReward[], from: number, to: number, revoke: boolean): { add: string[]; remove: string[] } {
  const add = rewards.filter((r) => from < r.invites && r.invites <= to).map((r) => r.roleId);
  const remove = revoke ? rewards.filter((r) => to < r.invites && r.invites <= from).map((r) => r.roleId) : [];
  return { add, remove };
}

export function validateRewards(rewards: readonly InviteReward[]): boolean {
  if (rewards.length > INVITE_LIMITS.rewardsMax) return false;
  if (new Set(rewards.map((r) => r.roleId)).size !== rewards.length) return false;
  return rewards.every((r) => Number.isInteger(r.invites) && r.invites >= 1 && r.invites <= 100_000 && /^\d{17,20}$/.test(r.roleId));
}

/** Reads stored invite settings; anything unreadable falls back to the defaults. */
export function normalizeInviteSettings(raw: unknown): InviteSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<InviteSettings>;
  const int = (v: unknown, max: number, d: number): number => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max ? v : d);
  const rewards = Array.isArray(r.rewards) ? r.rewards.filter((x): x is InviteReward => !!x && Number.isInteger(x.invites) && x.invites >= 1 && typeof x.roleId === 'string' && /^\d{17,20}$/.test(x.roleId)).slice(0, INVITE_LIMITS.rewardsMax) : [];
  return {
    fakeAccountDays: int(r.fakeAccountDays, INVITE_LIMITS.fakeAccountDaysMax, DEFAULT_INVITE_SETTINGS.fakeAccountDays),
    fakeLeaveMinutes: int(r.fakeLeaveMinutes, INVITE_LIMITS.fakeLeaveMinutesMax, DEFAULT_INVITE_SETTINGS.fakeLeaveMinutes),
    rewards,
    revokeRewards: r.revokeRewards === true,
  };
}
