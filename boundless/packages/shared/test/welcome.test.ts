import { describe, expect, it } from 'vitest';
import { DEFAULT_WELCOME_SETTINGS, WELCOME_LIMITS, normalizeWelcomeSettings, renderWelcome, validateWelcomeMessage, type WelcomeVars } from '../src/welcome';

const vars: WelcomeVars = { userId: '100000000000000001', userName: 'Ada', server: 'Cafe', memberCount: 42, inviterId: '100000000000000002', inviterName: null, invites: 7, unknown: 'someone' };

describe('renderWelcome', () => {
  it('fills in every variable', () => {
    expect(renderWelcome('{user} {user.name} {user.id} {server} #{membercount} {inviter} {invites}', vars, 500)).toBe('<@100000000000000001> Ada 100000000000000001 Cafe #42 <@100000000000000002> 7');
  });
  it('uses the fallback words when the inviter is unknown or vanity', () => {
    expect(renderWelcome('{inviter} {inviter.name} {invites}', { ...vars, inviterId: null, invites: null }, 100)).toBe('someone someone ?');
    expect(renderWelcome('{inviter}', { ...vars, inviterId: null, inviterName: 'the link' }, 100)).toBe('the link');
  });
  it('keeps unknown words and stops mass mentions, also from a server or member name', () => {
    expect(renderWelcome('{nope} {server} {user.name}', { ...vars, server: '@everyone', userName: '@here' }, 100)).toBe('{nope} @\u200beveryone @\u200bhere');
  });
  it('cuts to the maximum length', () => {
    expect(renderWelcome('x'.repeat(50), vars, 10)).toHaveLength(10);
  });
});

describe('validateWelcomeMessage', () => {
  const ok = DEFAULT_WELCOME_SETTINGS.welcome;
  it('accepts the defaults and a good embed', () => {
    expect(validateWelcomeMessage(ok)).toEqual([]);
    expect(validateWelcomeMessage({ ...ok, type: 'embed', title: 'Hi', color: 0x112233, imageUrl: 'https://example.com/a.png', channelId: '100000000000000021' })).toEqual([]);
  });
  it('reports each bad field', () => {
    expect(validateWelcomeMessage({ ...ok, channelId: 'x', type: 'card' as never, content: '  ', title: '', color: -1, imageUrl: 'http://a.b/c.png' }).sort()).toEqual(['channel', 'color', 'content', 'image', 'title', 'type']);
    expect(validateWelcomeMessage({ ...ok, content: 'x'.repeat(WELCOME_LIMITS.contentMax + 1) })).toEqual(['content']);
  });
});

describe('normalizeWelcomeSettings', () => {
  it('falls back to the defaults for junk, field by field', () => {
    expect(normalizeWelcomeSettings(null)).toEqual(DEFAULT_WELCOME_SETTINGS);
    const n = normalizeWelcomeSettings({ welcome: { content: '' }, goodbye: { channelId: '100000000000000021' }, autoRoleIds: ['100000000000000031', 'bad'], delaySec: 9999, dm: { enabled: true } });
    expect(n.welcome).toEqual(DEFAULT_WELCOME_SETTINGS.welcome);
    expect(n.goodbye.channelId).toBe('100000000000000021');
    expect(n.autoRoleIds).toEqual(['100000000000000031']);
    expect(n.delaySec).toBe(0);
    expect(n.dm.enabled).toBe(true);
  });
});
