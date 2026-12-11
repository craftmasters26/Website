import { isProtectedModule } from "./modules";

/**
 * Permission helpers shared by the bot, the workers and the API (the ChangeRequest processor re-checks with these).
 * Pure functions over a snapshot, so they are fast, deterministic and easy to test.
 *
 * The model, from Section 3 rule 5:
 *  - the OWNER can do everything;
 *  - a SECURITY ROLE (assigned only by the owner) can change protected modules;
 *  - an ADMINISTRATOR is NOT enough for protected modules, so a rogue admin cannot switch protection off;
 *  - TRUSTED users are the anti-nuke whitelist: exempt from automatic punishment, but with no extra rights to change settings.
 */

/** Discord permission bits (stable, documented values) that decide who counts as staff or a settings manager. */
export const PERMISSION_BITS = {
  kickMembers: 1n << 1n,
  banMembers: 1n << 2n,
  administrator: 1n << 3n,
  manageChannels: 1n << 4n,
  manageGuild: 1n << 5n,
  manageMessages: 1n << 13n,
  mentionEveryone: 1n << 17n,
  manageRoles: 1n << 28n,
  manageWebhooks: 1n << 29n,
  moderateMembers: 1n << 40n,
} as const;

/** Holding any of these makes a member staff. */
export const STAFF_PERMISSION_MASK =
  PERMISSION_BITS.administrator |
  PERMISSION_BITS.manageGuild |
  PERMISSION_BITS.manageMessages |
  PERMISSION_BITS.kickMembers |
  PERMISSION_BITS.banMembers |
  PERMISSION_BITS.moderateMembers;

/** Who is asking. `permissions` is the member's guild-level permission bitfield (0n when unknown). */
export interface AccessSubject {
  userId: string;
  roleIds: readonly string[];
  permissions: bigint;
}

/** What the server has configured. `ownerId` comes from Discord, the lists from the database. */
export interface GuildAccess {
  ownerId: string;
  securityRoleIds: readonly string[];
  trustedUserIds: readonly string[];
}

const hasAny = (permissions: bigint, mask: bigint): boolean => (permissions & mask) !== 0n;

export function isOwner(access: GuildAccess, subject: AccessSubject): boolean {
  return subject.userId === access.ownerId;
}

/** Holds a role the owner marked as a security role. */
export function isSecurityRole(access: GuildAccess, subject: AccessSubject): boolean {
  return subject.roleIds.some((roleId) => access.securityRoleIds.includes(roleId));
}

/** On the whitelist: the owner, or a user the owner added as trusted. */
export function isTrusted(access: GuildAccess, subject: AccessSubject): boolean {
  return isOwner(access, subject) || access.trustedUserIds.includes(subject.userId);
}

/**
 * Server staff: the owner, a security role, anyone with a moderation or management permission,
 * or (when given) a role from `staffRoleIds`.
 */
export function isStaff(access: GuildAccess, subject: AccessSubject, staffRoleIds: readonly string[] = []): boolean {
  return (
    isOwner(access, subject) ||
    isSecurityRole(access, subject) ||
    hasAny(subject.permissions, STAFF_PERMISSION_MASK) ||
    subject.roleIds.some((roleId) => staffRoleIds.includes(roleId))
  );
}

/** May change protected modules (anti-nuke, anti-raid, anti-spam, anti-webhook, bot quarantine). Owner or security role only. */
export function canManageProtected(access: GuildAccess, subject: AccessSubject): boolean {
  return isOwner(access, subject) || isSecurityRole(access, subject);
}

/** Single gate for "may this person change this module": protected modules need `canManageProtected`, others also accept Administrator or Manage Server. */
export function canChangeModule(moduleId: string, access: GuildAccess, subject: AccessSubject): boolean {
  if (canManageProtected(access, subject)) return true;
  if (isProtectedModule(moduleId)) return false;
  return hasAny(subject.permissions, PERMISSION_BITS.administrator | PERMISSION_BITS.manageGuild);
}

/** Only the owner may edit the anti-nuke whitelist (Phase 2 item 3): not security roles, not administrators. */
export function canEditWhitelist(access: GuildAccess, subject: AccessSubject): boolean {
  return isOwner(access, subject);
}
