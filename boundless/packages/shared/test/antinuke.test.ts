import { describe, expect, it } from 'vitest';
import {
  AUDIT_LOG_EVENT as E,
  NUKE_ACTIONS,
  NUKE_PRESET_THRESHOLDS,
  NUKE_PRESETS,
  classifyAuditEntry,
  grantsDangerous,
  isNukeExempt,
  normalizeSettings,
  resolveThresholds,
  type AuditEntryLike,
} from '../src/antinuke';
import { PERMISSION_BITS } from '../src/permissions';

const entry = (action: number, over: Partial<AuditEntryLike> = {}): AuditEntryLike => ({ action, executorId: 'actor', changes: [], ...over });
const actions = (e: AuditEntryLike, perms?: Record<string, bigint>) => classifyAuditEntry(e, { rolePermissions: (id) => perms?.[id] }).map((s) => s.action);
const ADMIN = String(PERMISSION_BITS.administrator);

describe('presets', () => {
  it('cover every action, and strict is never looser than balanced, balanced never looser than light', () => {
    for (const action of NUKE_ACTIONS) {
      const p = NUKE_PRESET_THRESHOLDS[action];
      expect(p.strict.count <= p.balanced.count && p.balanced.count <= p.light.count, action).toBe(true);
      expect(p.strict.windowSec).toBe(p.balanced.windowSec);
    }
    expect(NUKE_PRESETS).toEqual(['strict', 'balanced', 'light']);
  });

  it('resolves a preset, then applies overrides and switch-offs', () => {
    const base = resolveThresholds({ preset: 'balanced', overrides: {} });
    expect(base.channelDelete).toEqual({ enabled: true, count: 2, windowSec: 10 });
    const custom = resolveThresholds({ preset: 'strict', overrides: { channelDelete: { count: 7 }, botAdd: { enabled: false } } });
    expect(custom.channelDelete).toEqual({ enabled: true, count: 7, windowSec: 10 });
    expect(custom.botAdd.enabled).toBe(false);
    expect(custom.roleDelete.count).toBe(1);
  });

  it('normalizeSettings falls back to defaults for bad stored data', () => {
    expect(normalizeSettings(null)).toEqual({ preset: 'balanced', overrides: {} });
    expect(normalizeSettings({ preset: 'wild', overrides: { channelDelete: { count: 0, windowSec: 99999, enabled: 'yes' }, memberBan: { count: 4 }, nope: { count: 1 } } })).toEqual({
      preset: 'balanced',
      overrides: { memberBan: { count: 4 } },
    });
  });
});

describe('classifyAuditEntry', () => {
  it('maps channel, role, member, webhook, emoji, sticker and bot events', () => {
    expect(actions(entry(E.CHANNEL_CREATE))).toEqual(['channelCreate']);
    expect(actions(entry(E.CHANNEL_DELETE))).toEqual(['channelDelete']);
    expect(actions(entry(E.CHANNEL_OVERWRITE_UPDATE))).toEqual(['channelOverwriteEdit']);
    expect(actions(entry(E.CHANNEL_OVERWRITE_DELETE))).toEqual(['channelOverwriteEdit']);
    expect(actions(entry(E.ROLE_CREATE))).toEqual(['roleCreate']);
    expect(actions(entry(E.ROLE_DELETE))).toEqual(['roleDelete']);
    expect(actions(entry(E.MEMBER_KICK))).toEqual(['memberKick']);
    expect(actions(entry(E.MEMBER_BAN_ADD))).toEqual(['memberBan']);
    expect(actions(entry(E.WEBHOOK_CREATE))).toEqual(['webhookCreate']);
    expect(actions(entry(E.WEBHOOK_UPDATE))).toEqual(['webhookEdit']);
    expect(actions(entry(E.EMOJI_DELETE))).toEqual(['emojiDelete']);
    expect(actions(entry(E.STICKER_DELETE))).toEqual(['stickerDelete']);
    expect(actions(entry(E.BOT_ADD))).toEqual(['botAdd']);
  });

  it('ignores events that are not attack signals', () => {
    expect(actions(entry(72))).toEqual([]); // message delete
    expect(actions(entry(E.ROLE_UPDATE, { changes: [{ key: 'color', old: 1, new: 2 }] }))).toEqual([]);
  });

  it('counts a prune as that many kicks, capped', () => {
    expect(classifyAuditEntry(entry(E.MEMBER_PRUNE, { removedCount: 40 }))).toEqual([{ action: 'memberKick', weight: 40 }]);
    expect(classifyAuditEntry(entry(E.MEMBER_PRUNE, { removedCount: 5000 }))[0]?.weight).toBe(100);
    expect(classifyAuditEntry(entry(E.MEMBER_PRUNE))[0]?.weight).toBe(1);
  });

  it('counts a timeout when applied but not when lifted', () => {
    expect(actions(entry(E.MEMBER_UPDATE, { changes: [{ key: 'communication_disabled_until', new: '2026-01-01T00:00:00Z' }] }))).toEqual(['memberTimeout']);
    expect(actions(entry(E.MEMBER_UPDATE, { changes: [{ key: 'communication_disabled_until', old: '2026-01-01T00:00:00Z' }] }))).toEqual([]);
    expect(actions(entry(E.MEMBER_UPDATE, { changes: [{ key: 'nick', new: 'x' }] }))).toEqual([]);
  });

  it('flags role permission edits and dangerous grants, but not harmless edits or removals', () => {
    const edit = (oldP: string, newP: string) => actions(entry(E.ROLE_UPDATE, { changes: [{ key: 'permissions', old: oldP, new: newP }] }));
    expect(edit('0', ADMIN)).toEqual(['rolePermissionEdit', 'dangerousPermissionGrant']);
    expect(edit('0', String(1n << 11n))).toEqual(['rolePermissionEdit']); // Send Messages only
    expect(edit(ADMIN, '0')).toEqual(['rolePermissionEdit']); // taking Administrator away is not a grant
    expect(edit(ADMIN, ADMIN)).toEqual(['rolePermissionEdit']); // already had it
    expect(actions(entry(E.ROLE_CREATE, { changes: [{ key: 'permissions', new: ADMIN }] }))).toEqual(['roleCreate', 'dangerousPermissionGrant']);
  });

  it('flags handing a dangerous role to a member', () => {
    const add = { key: '$add', new: [{ id: 'r1', name: 'Mods' }] };
    expect(actions(entry(E.MEMBER_ROLE_UPDATE, { changes: [add] }), { r1: PERMISSION_BITS.manageRoles })).toEqual(['dangerousPermissionGrant']);
    expect(actions(entry(E.MEMBER_ROLE_UPDATE, { changes: [add] }), { r1: 1n << 11n })).toEqual([]);
    expect(actions(entry(E.MEMBER_ROLE_UPDATE, { changes: [add] }))).toEqual([]); // role unknown to the cache
  });

  it('flags only the server-setting changes that matter', () => {
    expect(actions(entry(E.GUILD_UPDATE, { changes: [{ key: 'vanity_url_code', new: 'x' }] }))).toEqual(['guildSettingsChange']);
    expect(actions(entry(E.GUILD_UPDATE, { changes: [{ key: 'name', new: 'x' }] }))).toEqual(['guildSettingsChange']);
    expect(actions(entry(E.GUILD_UPDATE, { changes: [{ key: 'afk_timeout', new: 60 }] }))).toEqual([]);
  });

  it('grantsDangerous handles junk input', () => {
    expect(grantsDangerous(undefined, 'not a number')).toBe(false);
    expect(grantsDangerous(null, ADMIN)).toBe(true);
  });
});

describe('whitelist', () => {
  const who = { ownerId: 'owner', trustedUserIds: ['friend'], selfId: 'me' };
  it('exempts the owner, trusted users and the bot itself, and nobody else', () => {
    expect(isNukeExempt('owner', who)).toBe(true);
    expect(isNukeExempt('friend', who)).toBe(true);
    expect(isNukeExempt('me', who)).toBe(true);
    expect(isNukeExempt('someone', who)).toBe(false);
    expect(isNukeExempt('otherbot', who)).toBe(false);
    expect(isNukeExempt('x', { ...who, selfId: null })).toBe(false);
  });
});
