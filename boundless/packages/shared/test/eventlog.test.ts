import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LOGGING_SETTINGS,
  LOG_CATEGORIES,
  LOG_EVENT_CATEGORIES,
  LOG_EVENT_CATEGORY,
  LOG_EVENT_KINDS,
  LOG_SWITCHABLE_KINDS,
  LOG_TYPE_CATEGORIES,
  categoryOf,
  diffFields,
  diffIds,
  diffPermissionBits,
  isEventEnabled,
  moderationCategory,
  normalizeLoggingSettings,
  resolveRoute,
  sampleKindOf,
  shouldSkip,
} from '../src/eventlog';
import { LoggingConfigSchema } from '../src/moduleConfigs';

const CH = '100000000000000001';
const CH2 = '100000000000000002';
const ROLE = '100000000000000009';

describe('event log catalog', () => {
  it('has the 21 categories (12 event groups + 9 log types) and every kind belongs to one of them', () => {
    expect(LOG_CATEGORIES).toHaveLength(21);
    expect(LOG_TYPE_CATEGORIES).toHaveLength(9);
    expect(LOG_EVENT_CATEGORIES).toHaveLength(12);
    expect(LOG_CATEGORIES.length + 1).toBeLessThanOrEqual(25); // `/logs channel` lists them plus "all" as Discord choices
    for (const kind of LOG_EVENT_KINDS) expect(LOG_CATEGORIES.includes(categoryOf(kind))).toBe(true);
  });
  it('gives every category at least one kind, so `/logs test` always has a sample', () => {
    for (const c of LOG_CATEGORIES) expect(LOG_EVENT_KINDS.some((k) => LOG_EVENT_CATEGORY[k] === c)).toBe(true);
    expect(categoryOf(sampleKindOf('bans'))).toBe('bans');
  });
});

describe('per-event switches', () => {
  it('has every event of the log screens, each in a group that can be switched', () => {
    for (const k of ['message.pin', 'message.unpin', 'member.prune', 'member.update', 'voice.disconnect', 'channel.overwriteCreate', 'channel.overwriteUpdate', 'channel.overwriteDelete', 'thread.create', 'thread.update', 'thread.delete', 'invite.update', 'webhook.create', 'webhook.update', 'webhook.delete', 'event.create', 'event.update', 'event.delete', 'sticker.create', 'emoji.delete', 'ban.add', 'ban.remove', 'bot.add', 'role.create', 'server.update', 'channel.create'] as const) {
      expect(LOG_SWITCHABLE_KINDS).toContain(k);
    }
    for (const k of LOG_SWITCHABLE_KINDS) expect(LOG_EVENT_CATEGORIES as readonly string[]).toContain(categoryOf(k));
  });
  it('a kind nobody switched is on, and only explicit false turns it off', () => {
    const s = normalizeLoggingSettings({ events: { 'message.pin': false, 'thread.create': true, nonsense: false, 'role.create': 'no' } });
    expect(isEventEnabled(s, 'message.pin')).toBe(false);
    expect(isEventEnabled(s, 'thread.create')).toBe(true);
    expect(isEventEnabled(s, 'role.create')).toBe(true);
    expect(Object.keys(s.events)).toEqual(['message.pin', 'thread.create']);
    expect(LoggingConfigSchema.parse({ events: { 'message.pin': false } }).events).toEqual({ 'message.pin': false });
    expect(LoggingConfigSchema.safeParse({ events: { bogus: false } }).success).toBe(false);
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
