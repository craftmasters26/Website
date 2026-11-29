import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LOGGING_SETTINGS,
  LOG_CATEGORIES,
  LOG_EVENT_CATEGORY,
  LOG_EVENT_KINDS,
  categoryOf,
  diffFields,
  diffIds,
  diffPermissionBits,
  moderationCategory,
  normalizeLoggingSettings,
  resolveRoute,
  sampleKindOf,
  shouldSkip,
} from '../src/eventlog';

const CH = '100000000000000001';
const CH2 = '100000000000000002';
const ROLE = '100000000000000009';

describe('event log catalog', () => {
  it('has the 13 categories and every kind belongs to one of them', () => {
    expect(LOG_CATEGORIES).toHaveLength(13);
    for (const kind of LOG_EVENT_KINDS) expect(LOG_CATEGORIES.includes(categoryOf(kind))).toBe(true);
  });
  it('gives every category at least one kind, so `/logs test` always has a sample', () => {
    for (const c of LOG_CATEGORIES) expect(LOG_EVENT_KINDS.some((k) => LOG_EVENT_CATEGORY[k] === c)).toBe(true);
    expect(categoryOf(sampleKindOf('bans'))).toBe('bans');
  });
});

describe('routing', () => {
  it('sends a category to its own channel, else the main log channel, else nowhere', () => {
    const s = normalizeLoggingSettings({ categories: { bans: { enabled: true, channelId: CH } } });
    expect(resolveRoute(s, 'bans', CH2)).toEqual({ enabled: true, channelId: CH, source: 'category' });
    expect(resolveRoute(s, 'voice', CH2)).toEqual({ enabled: true, channelId: CH2, source: 'core' });
    expect(resolveRoute(s, 'voice', null)).toEqual({ enabled: true, channelId: null, source: 'none' });
  });
  it('a switched-off category has no channel even when one is set', () => {
    const s = normalizeLoggingSettings({ categories: { voice: { enabled: false, channelId: CH } } });
    expect(resolveRoute(s, 'voice', CH2).enabled).toBe(false);
    expect(resolveRoute(s, 'voice', CH2).channelId).toBeNull();
  });
  it('turns garbage settings into defaults instead of throwing', () => {
    expect(normalizeLoggingSettings(null)).toEqual(DEFAULT_LOGGING_SETTINGS);
    const s = normalizeLoggingSettings({ categories: { bans: { enabled: 'yes', channelId: 'nope' } }, ignoredChannelIds: ['x', CH, CH], ignoreBots: 'true' });
    expect(s.categories.bans).toEqual({ enabled: true, channelId: null });
    expect(s.ignoredChannelIds).toEqual([CH]);
    expect(s.ignoreBots).toBe(false);
  });
  it('maps moderation actions to a category', () => {
    expect(moderationCategory('tempban')).toBe('bans');
    expect(moderationCategory('purge')).toBe('channels');
    expect(moderationCategory('warn')).toBe('members');
  });
});

describe('ignore lists', () => {
  const s = normalizeLoggingSettings({ ignoredChannelIds: [CH], ignoredRoleIds: [ROLE], ignoreBots: true });
  it('skips ignored channels, and threads of ignored channels', () => {
    expect(shouldSkip(s, { channelId: CH })).toBe(true);
    expect(shouldSkip(s, { channelId: CH2, parentChannelId: CH })).toBe(true);
    expect(shouldSkip(s, { channelId: CH2 })).toBe(false);
  });
  it('skips bots and members with an ignored role', () => {
    expect(shouldSkip(s, { subjectIsBot: true })).toBe(true);
    expect(shouldSkip(s, { subjectRoleIds: [ROLE] })).toBe(true);
    expect(shouldSkip(s, { subjectRoleIds: ['1'.repeat(18)] })).toBe(false);
  });
});

describe('diff helpers', () => {
  it('finds added and removed ids', () => {
    expect(diffIds(['a', 'b'], ['b', 'c'])).toEqual({ added: ['c'], removed: ['a'] });
  });
  it('names the permission bits that changed', () => {
    const flags = { SendMessages: 1n << 11n, BanMembers: 1n << 2n, Administrator: 1n << 3n };
    expect(diffPermissionBits(String(1n << 11n), String((1n << 11n) | (1n << 3n)), flags)).toEqual({ added: ['Administrator'], removed: [] });
    expect(diffPermissionBits(1n << 2n, 0n, flags)).toEqual({ added: [], removed: ['BanMembers'] });
  });
  it('keeps only fields that changed', () => {
    expect(diffFields({ a: 'x', b: 1, c: null }, { a: 'x', b: 2, c: 'y' })).toEqual([
      { field: 'b', before: '1', after: '2' },
      { field: 'c', before: null, after: 'y' },
    ]);
  });
});
