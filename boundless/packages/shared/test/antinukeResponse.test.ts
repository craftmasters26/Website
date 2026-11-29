import { describe, expect, it } from 'vitest';
import {
  AUDIT_LOG_EVENT,
  PERMISSION_BITS,
  maintenanceCovers,
  needsRestore,
  normalizeResponseSettings,
  planResponse,
  revertOpsFor,
  type PlanInput,
  type TargetFacts,
} from '../src';

const E = AUDIT_LOG_EVENT;
const ALL = PERMISSION_BITS.banMembers | PERMISSION_BITS.kickMembers | PERMISSION_BITS.manageRoles;
const target = (over: Partial<TargetFacts> = {}): TargetFacts => ({
  present: true,
  isBot: false,
  topPosition: 3,
  roles: [
    { id: '1', position: 3, managed: false },
    { id: '2', position: 1, managed: false },
  ],
  ...over,
});
const input = (over: Partial<PlanInput> = {}): PlanInput => ({
  action: 'channelDelete',
  actorId: '9',
  settings: { punishment: 'ban', revert: true, restore: true },
  bot: { permissions: ALL, topPosition: 10 },
  target: target(),
  ...over,
});

describe('planResponse', () => {
  it('strips roles, bans, reverts and restores when everything is possible', () => {
    const p = planResponse(input());
    expect(p.strip).toEqual({ run: true, removeRoleIds: ['1', '2'], keepRoleIds: [] });
    expect(p.punish).toEqual({ run: true, kind: 'ban' });
    expect(p.revert.run).toBe(true);
    expect(p.restore.run).toBe(true);
  });

  it('keeps bot-managed roles and roles at or above the bot instead of asking Discord to remove them', () => {
    const p = planResponse(input({ target: target({ roles: [{ id: 'm', position: 2, managed: true }, { id: 'hi', position: 10, managed: false }, { id: 'lo', position: 1, managed: false }] }) }));
    expect(p.strip).toEqual({ run: true, removeRoleIds: ['lo'], keepRoleIds: ['m', 'hi'] });
  });

  it('attacker at or above the bot: no strip, no ban, but revert and restore still run', () => {
    const p = planResponse(input({ target: target({ topPosition: 10 }) }));
    expect(p.strip).toEqual({ run: false, reason: 'attackerAbove' });
    expect(p.punish).toEqual({ run: false, reason: 'attackerAbove' });
    expect(p.revert.run).toBe(true);
    expect(p.restore.run).toBe(true);
  });

  it('falls back to a kick when the bot cannot ban, and reports when it can do neither', () => {
    const noBan = planResponse(input({ bot: { permissions: PERMISSION_BITS.kickMembers, topPosition: 10 } }));
    expect(noBan.punish).toEqual({ run: true, kind: 'kick', fellBackFrom: 'ban' });
    const neither = planResponse(input({ bot: { permissions: 0n, topPosition: 10 } }));
    expect(neither.punish).toEqual({ run: false, reason: 'missingBan' });
    expect(neither.strip).toEqual({ run: false, reason: 'missingManageRoles' });
  });

  it('Administrator counts as every permission, but never as a higher role', () => {
    const p = planResponse(input({ bot: { permissions: PERMISSION_BITS.administrator, topPosition: 2 }, target: target({ topPosition: 5 }) }));
    expect(p.punish).toEqual({ run: false, reason: 'attackerAbove' });
  });

  it('an attacker who already left can still be banned, but not kicked', () => {
    const gone = target({ present: false, topPosition: -1, roles: [] });
    expect(planResponse(input({ target: gone })).punish).toEqual({ run: true, kind: 'ban' });
    expect(planResponse(input({ target: gone, settings: { punishment: 'kick', revert: true, restore: true } })).punish).toEqual({ run: false, reason: 'notMember' });
  });

  it('an unattributed signal (role reorder) only alerts and restores', () => {
    const p = planResponse(input({ action: 'rolePositionEdit', actorId: null, target: null }));
    expect(p.strip).toEqual({ run: false, reason: 'unknownActor' });
    expect(p.punish).toEqual({ run: false, reason: 'unknownActor' });
    expect(p.revert).toEqual({ run: false, reason: 'unknownActor' });
    expect(p.restore.run).toBe(true);
  });

  it('respects the settings and only restores what a backup can repair', () => {
    const p = planResponse(input({ settings: { punishment: 'kick', revert: false, restore: false } }));
    expect(p.punish).toEqual({ run: true, kind: 'kick' });
    expect(p.revert).toEqual({ run: false, reason: 'disabled' });
    expect(p.restore).toEqual({ run: false, reason: 'disabled' });
    expect(needsRestore('channelDelete')).toBe(true);
    expect(needsRestore('memberBan')).toBe(false);
    expect(planResponse(input({ action: 'botAdd' })).restore).toEqual({ run: false, reason: 'noRestoreNeeded' });
  });

  it('falls back to defaults for damaged stored settings', () => {
    expect(normalizeResponseSettings({ punishment: 'nuke', revert: 'yes' })).toEqual({ punishment: 'ban', revert: true, restore: true });
  });
});

describe('revertOpsFor', () => {
  const entry = (action: number, over: object = {}) => ({ action, executorId: '9', targetId: '123456789012345678', changes: [], ...over });

  it('undoes creations, bans and bot additions', () => {
    expect(revertOpsFor(entry(E.CHANNEL_CREATE))).toEqual([{ kind: 'deleteChannel', id: '123456789012345678' }]);
    expect(revertOpsFor(entry(E.ROLE_CREATE))).toEqual([{ kind: 'deleteRole', id: '123456789012345678' }]);
    expect(revertOpsFor(entry(E.MEMBER_BAN_ADD))).toEqual([{ kind: 'unban', userId: '123456789012345678' }]);
    expect(revertOpsFor(entry(E.BOT_ADD))).toEqual([{ kind: 'kickBot', userId: '123456789012345678' }]);
  });

  it('puts back old role permissions and the old server name, and leaves deletions to the restore job', () => {
    expect(revertOpsFor(entry(E.ROLE_UPDATE, { changes: [{ key: 'permissions', old: '8', new: '0' }] }))).toEqual([
      { kind: 'resetRolePermissions', roleId: '123456789012345678', permissions: '8' },
    ]);
    expect(revertOpsFor(entry(E.GUILD_UPDATE, { changes: [{ key: 'name', old: 'Home', new: 'Hacked' }] }))).toEqual([{ kind: 'resetGuildSetting', key: 'name', value: 'Home' }]);
    expect(revertOpsFor(entry(E.CHANNEL_DELETE))).toEqual([]);
    expect(revertOpsFor(entry(E.CHANNEL_CREATE, { targetId: 'not-an-id' }))).toEqual([]);
  });

  it('removes only the dangerous roles that were handed to a member', () => {
    const changes = [{ key: '$add', new: [{ id: '111111111111111111' }, { id: '222222222222222222' }] }];
    const ops = revertOpsFor(entry(E.MEMBER_ROLE_UPDATE, { changes }), { rolePermissions: (id) => (id === '222222222222222222' ? PERMISSION_BITS.administrator : 0n) });
    expect(ops).toEqual([{ kind: 'removeMemberRoles', userId: '123456789012345678', roleIds: ['222222222222222222'] }]);
  });
});

describe('maintenanceCovers', () => {
  const state = { until: 2000, enabledBy: 'o', actorIds: null };
  it('covers cleanup actions until it ends, and never bans, kicks, bots or permission grants', () => {
    expect(maintenanceCovers(state, 'channelDelete', '9', 1000)).toBe(true);
    expect(maintenanceCovers(state, 'channelDelete', '9', 2000)).toBe(false);
    for (const a of ['memberBan', 'memberKick', 'memberTimeout', 'botAdd', 'dangerousPermissionGrant', 'guildSettingsChange'] as const) {
      expect(maintenanceCovers(state, a, '9', 1000)).toBe(false);
    }
    expect(maintenanceCovers(null, 'channelDelete', '9', 1000)).toBe(false);
  });
  it('can be limited to named people', () => {
    const scoped = { ...state, actorIds: ['5'] };
    expect(maintenanceCovers(scoped, 'roleDelete', '5', 1000)).toBe(true);
    expect(maintenanceCovers(scoped, 'roleDelete', '6', 1000)).toBe(false);
  });
});
