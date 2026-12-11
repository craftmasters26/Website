import { describe, expect, it } from 'vitest';
import {
  AUDIT_LOG_EVENT as E,
  AntiNukeConfigSchema,
  DANGEROUS_CHANNEL_MASK,
  NUKE_ACTIONS,
  NUKE_LIMIT_GROUPS,
  PERMISSION_BITS,
  addNukeHeat,
  changesVanity,
  classifyAuditEntry,
  coolNukeHeat,
  defaultGuardSettings,
  isQuarantineExempt,
  limitGroupOf,
  normalizeGuardSettings,
  quarantineFindings,
  type AuditEntryLike,
  type QuarantineContext,
  type QuarantineSettings,
} from '../src';

const GUILD = '100000000000000001';
const ROLE = '200000000000000002';
const EMPTY_ROLE = '200000000000000003';
const ctx: QuarantineContext = {
  guildId: GUILD,
  rolePermissions: (id) => (id === ROLE ? PERMISSION_BITS.administrator : 0n),
  roleMemberCount: (id) => (id === ROLE ? 3 : id === '200000000000000009' ? 80 : id === EMPTY_ROLE ? 0 : undefined),
  memberCount: 100,
};
const q = (over: Partial<QuarantineSettings> = {}): QuarantineSettings => ({ ...defaultGuardSettings().quarantine, enabled: true, ...over });
const roleUpdate = (target: string, oldP: string, newP: string): AuditEntryLike => ({ action: E.ROLE_UPDATE, executorId: 'x', targetId: target, changes: [{ key: 'permissions', old: oldP, new: newP }] });
const ADMIN = String(PERMISSION_BITS.administrator);

describe('webhook deletions', () => {
  it('is a monitored action', () => {
    expect(NUKE_ACTIONS).toContain('webhookDelete');
    expect(classifyAuditEntry({ action: E.WEBHOOK_DELETE, executorId: 'x', changes: [] })).toEqual([{ action: 'webhookDelete', weight: 1 }]);
    expect(limitGroupOf('webhookDelete')).toBe('webhookDeletions');
  });
});

describe('limit groups', () => {
  it('maps kicks and bans together and ignores other actions', () => {
    expect(limitGroupOf('memberKick')).toBe('kicksBans');
    expect(limitGroupOf('memberBan')).toBe('kicksBans');
    expect(limitGroupOf('emojiDelete')).toBeNull();
  });
  it('defaults follow the dashboard design', () => {
    const d = defaultGuardSettings();
    expect(d.limits.kicksBans).toEqual({ enabled: true, minuteLimit: 5, hourLimit: 15, heat: 20 });
    expect(d.limits.webhookCreations.enabled).toBe(false);
    expect(NUKE_LIMIT_GROUPS).toHaveLength(7);
  });
  it('normalizing repairs bad values and keeps hour >= minute', () => {
    const s = normalizeGuardSettings({ limits: { kicksBans: { minuteLimit: 30, hourLimit: 5, heat: 'x' }, roleCreations: 5 }, detectPrunes: 'yes' });
    expect(s.limits.kicksBans.minuteLimit).toBe(30);
    expect(s.limits.kicksBans.hourLimit).toBe(30);
    expect(s.limits.kicksBans.heat).toBe(20);
    expect(s.limits.roleCreations).toEqual(defaultGuardSettings().limits.roleCreations);
    expect(s.detectPrunes).toBe(true);
  });
  it('the zod schema fills the defaults', () => {
    const c = AntiNukeConfigSchema.parse({});
    expect(c.limits.channelDeletions).toEqual({ enabled: true, minuteLimit: 3, hourLimit: 8, heat: 25 });
    expect(c.quarantine.enabled).toBe(false);
    expect(c.detectPrunes).toBe(true);
    expect(AntiNukeConfigSchema.safeParse({ limits: { kicksBans: { minuteLimit: 0 } } }).success).toBe(false);
  });
});

describe('heat per action', () => {
  it('cools 10 per minute', () => {
    expect(coolNukeHeat({ heat: 50, at: 0 }, 120_000).heat).toBe(30);
    expect(coolNukeHeat({ heat: 5, at: 0 }, 600_000).heat).toBe(0);
  });
  it('adds up across actions', () => {
    let h = addNukeHeat(null, 25, 0);
    h = addNukeHeat(h, 25, 0);
    h = addNukeHeat(h, 25, 0);
    h = addNukeHeat(h, 25, 0);
    expect(h.heat).toBe(100);
  });
});

describe('auto quarantine', () => {
  it('does nothing when off', () => {
    expect(quarantineFindings(roleUpdate(ROLE, '0', ADMIN), q({ enabled: false }), ctx)).toEqual([]);
  });
  it('base mode watches roles that members hold', () => {
    const f = quarantineFindings(roleUpdate(ROLE, '0', ADMIN), q(), ctx);
    expect(f.map((x) => x.kind)).toEqual(['role']);
    expect(f[0]?.revert).toEqual([{ kind: 'resetRolePermissions', roleId: ROLE, permissions: '0' }]);
    expect(quarantineFindings(roleUpdate(EMPTY_ROLE, '0', ADMIN), q(), ctx)).toEqual([]);
  });
  it('strict mode also watches empty roles and new roles', () => {
    expect(quarantineFindings(roleUpdate(EMPTY_ROLE, '0', ADMIN), q({ strictMode: true }), ctx).map((x) => x.kind)).toEqual(['role']);
    const created: AuditEntryLike = { action: E.ROLE_CREATE, executorId: 'x', targetId: EMPTY_ROLE, changes: [{ key: 'permissions', new: ADMIN }] };
    const f = quarantineFindings(created, q({ strictMode: true }), ctx);
    expect(f[0]?.revert).toEqual([{ kind: 'deleteRole', id: EMPTY_ROLE }]);
  });
  it('ignores edits that grant nothing new', () => {
    expect(quarantineFindings(roleUpdate(ROLE, ADMIN, ADMIN), q(), ctx)).toEqual([]);
    expect(quarantineFindings(roleUpdate(ROLE, '0', String(1n << 11n)), q(), ctx)).toEqual([]);
  });
  it('public roles ignore the whitelist', () => {
    const f = quarantineFindings(roleUpdate(GUILD, '0', ADMIN), q({ monitorPublicRoles: true }), ctx);
    expect(f.map((x) => [x.kind, x.ignoresWhitelist])).toEqual([['publicRole', true]]);
    const main = quarantineFindings(roleUpdate('200000000000000009', '0', ADMIN), q({ monitorPublicRoles: true }), ctx);
    expect(main[0]?.kind).toBe('publicRole');
  });
  it('member role additions need strict member role', () => {
    const e: AuditEntryLike = { action: E.MEMBER_ROLE_UPDATE, executorId: 'x', targetId: '300000000000000001', changes: [{ key: '$add', new: [{ id: ROLE }] }] };
    expect(quarantineFindings(e, q(), ctx)).toEqual([]);
    const f = quarantineFindings(e, q({ strictMemberRole: true }), ctx);
    expect(f[0]?.kind).toBe('memberRole');
    expect(f[0]?.revert).toEqual([{ kind: 'removeMemberRoles', userId: '300000000000000001', roleIds: [ROLE] }]);
  });
  it('channel permissions on @everyone', () => {
    const bits = String(PERMISSION_BITS.manageChannels);
    const e: AuditEntryLike = { action: E.CHANNEL_OVERWRITE_UPDATE, executorId: 'x', targetId: '400000000000000001', overwriteTargetId: GUILD, changes: [{ key: 'allow', old: '0', new: bits }] };
    expect(quarantineFindings(e, q(), ctx)).toEqual([]);
    expect(quarantineFindings(e, q({ monitorChannelPermissions: true }), ctx).map((x) => x.kind)).toEqual(['channelPermission']);
    const harmless = { ...e, changes: [{ key: 'allow', old: '0', new: String(1n << 10n) }] };
    expect(quarantineFindings(harmless, q({ monitorChannelPermissions: true }), ctx)).toEqual([]);
    const member = { ...e, overwriteTargetId: '300000000000000001' };
    expect(quarantineFindings(member, q({ monitorChannelPermissions: true }), ctx)).toEqual([]);
    expect(DANGEROUS_CHANNEL_MASK & PERMISSION_BITS.mentionEveryone).not.toBe(0n);
  });
  it('exemptions', () => {
    const who = { ownerId: 'owner', selfId: 'bot', trustedUserIds: ['trusted'], whitelistUserIds: ['white'] };
    expect(isQuarantineExempt({ ignoresWhitelist: false }, 'owner', who)).toBe(true);
    expect(isQuarantineExempt({ ignoresWhitelist: false }, 'trusted', who)).toBe(true);
    expect(isQuarantineExempt({ ignoresWhitelist: false }, 'white', who)).toBe(true);
    expect(isQuarantineExempt({ ignoresWhitelist: true }, 'trusted', who)).toBe(false);
    expect(isQuarantineExempt({ ignoresWhitelist: true }, 'white', who)).toBe(false);
    expect(isQuarantineExempt({ ignoresWhitelist: true }, 'owner', who)).toBe(true);
    expect(isQuarantineExempt({ ignoresWhitelist: true }, 'bot', who)).toBe(true);
  });
});

describe('vanity guard', () => {
  it('spots a vanity change', () => {
    expect(changesVanity({ action: E.GUILD_UPDATE, executorId: 'x', changes: [{ key: 'vanity_url_code', old: 'a', new: 'b' }] })).toBe(true);
    expect(changesVanity({ action: E.GUILD_UPDATE, executorId: 'x', changes: [{ key: 'name', old: 'a', new: 'b' }] })).toBe(false);
  });
});
