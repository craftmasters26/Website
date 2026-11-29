import { describe, expect, it } from 'vitest';
import { DEFAULT_NETWORK_SETTINGS as D, INVITE_ALPHABET, NETWORK_LIMITS as L, cleanNetworkName, isFeedAction, newInviteCode, normalizeInviteCode, planShare, resolveNetworkSettings, sameOwner } from '../src/network';

describe('network invite codes', () => {
  it('makes codes of the right length from the hand-typable alphabet', () => {
    let i = 0;
    const code = newInviteCode(() => i++ % INVITE_ALPHABET.length);
    expect(code).toHaveLength(L.inviteCodeLength);
    expect(code.split('').every((c) => INVITE_ALPHABET.includes(c))).toBe(true);
    expect(INVITE_ALPHABET).not.toContain('O');
    expect(INVITE_ALPHABET).not.toContain('0');
  });
  it('reads what a person typed: case, spaces and dashes do not matter', () => {
    expect(normalizeInviteCode('abcde-23456')).toBe('ABCDE23456');
    expect(normalizeInviteCode(' abcde 23456 ')).toBe('ABCDE23456');
    expect(normalizeInviteCode('ABCDE2345')).toBeNull();
    expect(normalizeInviteCode('ABCDE2345O')).toBeNull();
    expect(normalizeInviteCode('')).toBeNull();
  });
});

describe('network rules', () => {
  it('cleans network names', () => {
    expect(cleanNetworkName('  My   Servers ')).toBe('My Servers');
    expect(cleanNetworkName('ab')).toBeNull();
    expect(cleanNetworkName('x'.repeat(41))).toBeNull();
    expect(cleanNetworkName('hi @everyone')).toBeNull();
  });
  it('decides what a receiving server does with an action', () => {
    expect(planShare('ban', D, D)).toBe('apply');
    expect(planShare('ban', D, { ...D, applyBans: false })).toBe('log');
    expect(planShare('ban', { ...D, shareBans: false }, D)).toBe('log');
    expect(planShare('unban', D, D)).toBe('log'); // unbans are off by default on both sides
    expect(planShare('unban', { ...D, shareUnbans: true }, { ...D, applyUnbans: true })).toBe('apply');
    expect(planShare('kick', D, D)).toBe('log'); // kicks, timeouts and warnings are only ever shown
    expect(planShare('ban', { ...D, shareLogs: false, shareBans: false }, D)).toBe('skip');
    expect(planShare('warn', D, { ...D, showLogs: false })).toBe('skip');
  });
  it('fills in settings and ignores wrong types', () => {
    expect(resolveNetworkSettings(undefined)).toEqual(D);
    expect(resolveNetworkSettings({ applyBans: false, shareLogs: 'yes', logChannelId: '100000000000000021' })).toEqual({ ...D, applyBans: false, logChannelId: '100000000000000021' });
    expect(resolveNetworkSettings({ logChannelId: 'not-an-id' }).logChannelId).toBeNull();
  });
  it('links only servers with the same known owner; only some actions are in the feed', () => {
    expect(sameOwner('1', '1')).toBe(true);
    expect(sameOwner('1', '2')).toBe(false);
    expect(sameOwner(null, null)).toBe(false);
    expect(isFeedAction('ban')).toBe(true);
    expect(isFeedAction('tempban')).toBe(false);
    expect(isFeedAction('note')).toBe(false);
  });
});
