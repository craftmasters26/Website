import { describe, expect, it } from 'vitest';
import {
  BotQuarantineConfigSchema,
  BOTQ_LIMITS,
  PERMISSION_BITS,
  buildBotQuarantineId,
  countPermissionBits,
  dangerousPermissionsIn,
  isProtectedModule,
  normalizeBotQuarantineSettings,
  parseBotQuarantineId,
  parsePendingBot,
  type PendingBot,
} from '../src';

const G = '111111111111111111';
const B = '333333333333333333';
const rec: PendingBot = { guildId: G, botId: B, botName: 'Helper', addedAt: 1_700_000_000_000, addedBy: '222222222222222222', requested: '8', managedRoleId: '444444444444444444', removedRoleIds: ['555555555555555555'], strip: 'done', messages: [{ channelId: '666666666666666666', messageId: '777777777777777777', where: 'dm' }] };

describe('bot quarantine rules', () => {
  it('is a protected module', () => {
    expect(isProtectedModule('botquarantine')).toBe(true);
  });
  it('lists the dangerous permissions a bot asked for, in a fixed order', () => {
    expect(dangerousPermissionsIn(0n)).toEqual([]);
    expect(dangerousPermissionsIn(PERMISSION_BITS.kickMembers | PERMISSION_BITS.administrator)).toEqual(['administrator', 'kickMembers']);
    expect(dangerousPermissionsIn(1n << 11n)).toEqual([]); // Send Messages is harmless
  });
  it('counts permission bits, including bits above 2^53', () => {
    expect(countPermissionBits(0n)).toBe(0);
    expect(countPermissionBits((1n << 3n) | (1n << 40n) | (1n << 60n))).toBe(3);
  });
  it('round-trips the button ids and rejects anything else', () => {
    for (const action of ['approve', 'kick'] as const) {
      const id = buildBotQuarantineId(action, G, B);
      expect(id.length).toBeLessThanOrEqual(100);
      expect(parseBotQuarantineId(id)).toEqual({ action, guildId: G, botId: B });
    }
    expect(parseBotQuarantineId('bnd:bq:x:' + G + ':' + B)).toBeNull();
    expect(parseBotQuarantineId('bnd:bq:a:abc:' + B)).toBeNull();
    expect(parseBotQuarantineId('bnd:cf:a:' + G + ':' + B)).toBeNull();
    expect(parseBotQuarantineId('bnd:bq:a:' + G)).toBeNull();
  });
  it('reads a stored record back, and gives null for damaged ones', () => {
    expect(parsePendingBot(JSON.stringify(rec))).toEqual(rec);
    expect(parsePendingBot(null)).toBeNull();
    expect(parsePendingBot('not json')).toBeNull();
    expect(parsePendingBot(JSON.stringify({ ...rec, requested: '-1' }))).toBeNull();
    expect(parsePendingBot(JSON.stringify({ ...rec, strip: 'maybe' }))).toBeNull();
    expect(parsePendingBot(JSON.stringify({ ...rec, messages: [{ channelId: '1', messageId: '2', where: 'dm' }] }))).toBeNull();
  });
  it('falls back to safe settings and clamps the pending cap', () => {
    expect(normalizeBotQuarantineSettings(undefined)).toEqual({ dmOwner: true, maxPending: BOTQ_LIMITS.defaultMaxPending });
    expect(normalizeBotQuarantineSettings({ dmOwner: false, maxPending: 5000 })).toEqual({ dmOwner: false, maxPending: BOTQ_LIMITS.maxPendingMax });
    expect(normalizeBotQuarantineSettings({ maxPending: 0 }).maxPending).toBe(1);
    expect(normalizeBotQuarantineSettings({ maxPending: 'many' }).maxPending).toBe(BOTQ_LIMITS.defaultMaxPending);
  });
  it('has a config schema with safe defaults', () => {
    expect(BotQuarantineConfigSchema.parse({})).toEqual({ dmOwner: true, maxPending: BOTQ_LIMITS.defaultMaxPending });
    expect(BotQuarantineConfigSchema.safeParse({ maxPending: 0 }).success).toBe(false);
  });
});
