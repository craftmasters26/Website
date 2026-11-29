import { describe, expect, it } from 'vitest';
import { PERMISSION_BITS, canChangeModule, canEditWhitelist, canManageProtected, isOwner, isSecurityRole, isStaff, isTrusted, type AccessSubject, type GuildAccess } from '../src/permissions';

const access: GuildAccess = { ownerId: 'owner', securityRoleIds: ['sec'], trustedUserIds: ['friend'] };
const who = (userId: string, roleIds: string[] = [], permissions = 0n): AccessSubject => ({ userId, roleIds, permissions });
const ADMIN = PERMISSION_BITS.administrator;

describe('permission helpers', () => {
  it('isOwner only matches the owner', () => {
    expect(isOwner(access, who('owner'))).toBe(true);
    expect(isOwner(access, who('someone', ['sec'], ADMIN))).toBe(false);
  });

  it('isSecurityRole needs a security role, not just any role or Administrator', () => {
    expect(isSecurityRole(access, who('a', ['x', 'sec']))).toBe(true);
    expect(isSecurityRole(access, who('a', ['x'], ADMIN))).toBe(false);
  });

  it('isTrusted covers trusted users and the owner, but not roles', () => {
    expect(isTrusted(access, who('friend'))).toBe(true);
    expect(isTrusted(access, who('owner'))).toBe(true);
    expect(isTrusted(access, who('a', ['sec']))).toBe(false);
  });

  it('isStaff accepts the owner, security roles, moderation permissions and listed staff roles', () => {
    expect(isStaff(access, who('owner'))).toBe(true);
    expect(isStaff(access, who('a', ['sec']))).toBe(true);
    expect(isStaff(access, who('a', [], PERMISSION_BITS.moderateMembers))).toBe(true);
    expect(isStaff(access, who('a', [], PERMISSION_BITS.banMembers))).toBe(true);
    expect(isStaff(access, who('a', ['mods']))).toBe(false);
  });

  it('isStaff honours staffRoleIds passed as the third argument', () => {
    expect(isStaff(access, who('a', ['mods']), ['mods'])).toBe(true);
    expect(isStaff(access, who('a', ['other']), ['mods'])).toBe(false);
    expect(isStaff(access, who('a'))).toBe(false);
  });

  it('a rogue administrator cannot manage protected modules', () => {
    expect(canManageProtected(access, who('admin', ['adminrole'], ADMIN))).toBe(false);
    expect(canManageProtected(access, who('friend'))).toBe(false); // trusted is not enough either
    expect(canManageProtected(access, who('owner'))).toBe(true);
    expect(canManageProtected(access, who('a', ['sec']))).toBe(true);
  });

  it('canChangeModule: protected modules need owner or security role, others also accept Administrator or Manage Server', () => {
    expect(canChangeModule('antinuke', access, who('admin', [], ADMIN))).toBe(false);
    expect(canChangeModule('antinuke', access, who('a', ['sec']))).toBe(true);
    expect(canChangeModule('polls', access, who('admin', [], ADMIN))).toBe(true);
    expect(canChangeModule('polls', access, who('mgr', [], PERMISSION_BITS.manageGuild))).toBe(true);
    expect(canChangeModule('polls', access, who('nobody'))).toBe(false);
    expect(canChangeModule('polls', access, who('mod', [], PERMISSION_BITS.moderateMembers))).toBe(false);
  });

  it('only the owner can edit the whitelist', () => {
    expect(canEditWhitelist(access, who('owner'))).toBe(true);
    expect(canEditWhitelist(access, who('a', ['sec']))).toBe(false);
    expect(canEditWhitelist(access, who('admin', [], ADMIN))).toBe(false);
    expect(canEditWhitelist(access, who('friend'))).toBe(false);
  });
});
