import { describe, expect, it } from 'vitest';
import {
  DEFAULT_STAFFGUARD_SETTINGS,
  PERMISSION_BITS,
  STAFFGUARD_LIMITS,
  StaffGuardConfigSchema,
  addedRoles,
  assessRisk,
  findRoleGrant,
  isSensitiveRole,
  normalizeStaffGuardSettings,
  snowflakeTime,
  type RoleAuditEntry,
} from '../src';

const U = '333333333333333333';
const R = '444444444444444444';
const NOW = 1_700_000_000_000;
const DAY = 86_400_000;
const HOUR = 3_600_000;
const S = DEFAULT_STAFFGUARD_SETTINGS;
const idAt = (ms: number): string => String((BigInt(ms) - 1_420_070_400_000n) << 22n);
const entry = (over: Partial<RoleAuditEntry> = {}): RoleAuditEntry => ({ id: idAt(NOW - 5_000), action_type: 25, user_id: '999999999999999999', target_id: U, changes: [{ key: '$add', new_value: [{ id: R, name: 'Mod' }] }], ...over });

describe('staff guard rules', () => {
  it('reads stored settings defensively', () => {
    expect(normalizeStaffGuardSettings(undefined)).toEqual(S);
    const s = normalizeStaffGuardSettings({ minAccountAgeDays: 9999, minMemberAgeHours: -5, sensitiveRoleIds: [R, R, 'nope'], autoDetect: 'yes' });
    expect(s.minAccountAgeDays).toBe(STAFFGUARD_LIMITS.accountAgeDaysMax);
    expect(s.minMemberAgeHours).toBe(0);
    expect(s.sensitiveRoleIds).toEqual([R]);
    expect(s.autoDetect).toBe(true);
  });

  it('the config schema accepts its own defaults', () => {
    expect(StaffGuardConfigSchema.parse({})).toEqual(S);
  });

  it('calls a role sensitive by id or by permission, never a managed one', () => {
    expect(isSensitiveRole({ id: R, permissions: 0n, managed: false }, S)).toBe(false);
    expect(isSensitiveRole({ id: R, permissions: PERMISSION_BITS.manageMessages, managed: false }, S)).toBe(true);
    expect(isSensitiveRole({ id: R, permissions: PERMISSION_BITS.manageRoles, managed: false }, S)).toBe(true);
    expect(isSensitiveRole({ id: R, permissions: 0n, managed: false }, { ...S, sensitiveRoleIds: [R] })).toBe(true);
    expect(isSensitiveRole({ id: R, permissions: PERMISSION_BITS.administrator, managed: false }, { ...S, autoDetect: false })).toBe(false);
    expect(isSensitiveRole({ id: R, permissions: PERMISSION_BITS.administrator, managed: true }, { ...S, sensitiveRoleIds: [R] })).toBe(false);
  });

  it('finds risky accounts: new account, new member, flagged', () => {
    expect(assessRisk({ createdAt: NOW - 400 * DAY, joinedAt: NOW - 90 * DAY, flagged: false }, S, NOW)).toEqual([]);
    expect(assessRisk({ createdAt: NOW - 3 * DAY, joinedAt: NOW - 90 * DAY, flagged: false }, S, NOW)).toEqual([{ signal: 'new_account', days: 3 }]);
    expect(assessRisk({ createdAt: NOW - 400 * DAY, joinedAt: NOW - 5 * HOUR, flagged: false }, S, NOW)).toEqual([{ signal: 'new_member', hours: 5 }]);
    expect(assessRisk({ createdAt: NOW - 400 * DAY, joinedAt: NOW - 90 * DAY, flagged: true }, S, NOW)).toEqual([{ signal: 'flagged' }]);
    expect(assessRisk({ createdAt: NOW - 400 * DAY, joinedAt: NOW - 90 * DAY, flagged: true }, { ...S, checkFlagged: false }, NOW)).toEqual([]);
  });

  it('turns an age check off with 0, and skips the join check when the join time is unknown', () => {
    expect(assessRisk({ createdAt: NOW - DAY, joinedAt: null, flagged: false }, { ...S, minAccountAgeDays: 0 }, NOW)).toEqual([]);
    expect(assessRisk({ createdAt: NOW - 400 * DAY, joinedAt: NOW - HOUR, flagged: false }, { ...S, minMemberAgeHours: 0 }, NOW)).toEqual([]);
    expect(assessRisk({ createdAt: NOW - 400 * DAY, joinedAt: null, flagged: false }, S, NOW)).toEqual([]);
  });

  it('tells which roles were added, and when it cannot tell', () => {
    expect(addedRoles(['a', 'b'], ['a', 'b', 'c'])).toEqual({ roleIds: ['c'], known: true });
    expect(addedRoles(['a', 'b'], ['a'])).toEqual({ roleIds: [], known: true });
    expect(addedRoles(null, ['a', 'b'])).toEqual({ roleIds: ['a', 'b'], known: false });
  });

  it('finds who gave a role from recent audit entries only', () => {
    expect(findRoleGrant([entry()], U, R, NOW)).toEqual({ grantorId: '999999999999999999' });
    expect(findRoleGrant([entry({ id: idAt(NOW - 10 * 60_000) })], U, R, NOW)).toBeNull(); // too old
    expect(findRoleGrant([entry({ target_id: '111111111111111111' })], U, R, NOW)).toBeNull(); // someone else
    expect(findRoleGrant([entry({ changes: [{ key: '$remove', new_value: [{ id: R }] }] })], U, R, NOW)).toBeNull(); // a removal
    expect(findRoleGrant([entry({ action_type: 24 })], U, R, NOW)).toBeNull(); // a different kind of change
    const newer = entry({ id: idAt(NOW - 1_000), user_id: '888888888888888888' });
    expect(findRoleGrant([entry(), newer], U, R, NOW)).toEqual({ grantorId: '888888888888888888' });
  });

  it('reads the time out of a snowflake', () => {
    expect(snowflakeTime(idAt(NOW))).toBe(NOW);
    expect(snowflakeTime('not a number')).toBe(0);
  });
});
