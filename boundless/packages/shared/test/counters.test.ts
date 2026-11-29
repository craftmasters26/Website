import { describe, expect, it } from 'vitest';
import {
  COUNTER_LIMITS,
  encodeFeedValue,
  formatCount,
  isFeedStale,
  newCounterId,
  normalizeBasicCounters,
  normalizeSocialCounters,
  normalizeSocialSource,
  parseFeedValue,
  renderCounterName,
  sameChannelName,
  validateTemplate,
  LIMITS,
  createTranslator,
} from '../src';

describe('counter templates', () => {
  it('needs {count} and nothing else between braces', () => {
    expect(validateTemplate('Members: {count}')).toEqual([]);
    expect(validateTemplate('   ')).toEqual(['empty']);
    expect(validateTemplate('Members')).toEqual(['no_count']);
    expect(validateTemplate('{count} {user}')).toEqual(['unknown_placeholder']);
    expect(validateTemplate('x'.repeat(COUNTER_LIMITS.templateMax) + '{count}')).toContain('too_long');
  });
  it('renders one line of at most 100 characters', () => {
    expect(renderCounterName('Members: {count}', 1234567, 'full')).toBe('Members: 1,234,567');
    expect(renderCounterName('A\n{count}\t{count}', 5, 'full')).toBe('A 5 5');
    expect(renderCounterName('x'.repeat(90) + '{count}', 123456789, 'full').length).toBe(100);
  });
  it('compares names the way Discord stores text channel names', () => {
    expect(sameChannelName('members-5', 'Members 5')).toBe(true);
    expect(sameChannelName('members-5', 'Members 6')).toBe(false);
  });
});

describe('number formats', () => {
  it('full groups thousands', () => {
    expect(formatCount(0, 'full')).toBe('0');
    expect(formatCount(999, 'full')).toBe('999');
    expect(formatCount(1000, 'full')).toBe('1,000');
  });
  it('compact rounds down and never shows 1000K', () => {
    expect(formatCount(999, 'compact')).toBe('999');
    expect(formatCount(1000, 'compact')).toBe('1K');
    expect(formatCount(1234, 'compact')).toBe('1.2K');
    expect(formatCount(999_999, 'compact')).toBe('999.9K');
    expect(formatCount(2_500_000, 'compact')).toBe('2.5M');
    expect(formatCount(-5, 'compact')).toBe('0');
  });
});

describe('social sources', () => {
  it('cleans and checks each provider', () => {
    expect(normalizeSocialSource('twitch', '@SomeStreamer')).toBe('somestreamer');
    expect(normalizeSocialSource('reddit', 'r/Discord_Bots')).toBe('discord_bots');
    expect(normalizeSocialSource('youtube', '@MyChannel')).toBe('@mychannel');
    expect(normalizeSocialSource('youtube', 'UCabcdefghijklmnopqrstuv')).toBe('UCabcdefghijklmnopqrstuv');
    expect(normalizeSocialSource('bluesky', 'name.bsky.social')).toBe('name.bsky.social');
    expect(normalizeSocialSource('x', 'https://x.com/someone')).toBe('someone');
  });
  it('refuses what does not fit', () => {
    expect(normalizeSocialSource('twitch', 'ab')).toBeNull();
    expect(normalizeSocialSource('x', 'a'.repeat(16))).toBeNull();
    expect(normalizeSocialSource('youtube', 'plain name')).toBeNull();
    expect(normalizeSocialSource('kick', '')).toBeNull();
  });
});

describe('feed values and stored counters', () => {
  it('round-trips a feed value and detects stale ones', () => {
    const raw = encodeFeedValue({ value: 42.9, at: 1000 });
    expect(parseFeedValue(raw)).toEqual({ value: 42, at: 1000 });
    expect(parseFeedValue('nope')).toBeNull();
    expect(parseFeedValue('{"v":-1,"at":5}')).toBeNull();
    expect(isFeedStale({ value: 1, at: 1000 }, 1000 + COUNTER_LIMITS.feedMaxAgeMs + 1)).toBe(true);
    expect(isFeedStale({ value: 1, at: 1000 }, 1000 + 5)).toBe(false);
  });
  it('keeps valid stored entries and drops broken ones', () => {
    const good = { id: 'abc123', channelId: '100000000000000001', kind: 'members', template: 'Members: {count}', format: 'compact', createdBy: '100000000000000002', createdAt: 5 };
    expect(normalizeBasicCounters({ counters: [good, { ...good, id: 'x' }, { ...good, kind: 'nope' }, { ...good, template: 'no number' }, 7] })).toHaveLength(1);
    const social = { ...good, kind: undefined, provider: 'twitch', source: 'Streamer' };
    expect(normalizeSocialCounters({ counters: [social] })[0]?.source).toBe('streamer');
    expect(normalizeBasicCounters(undefined)).toEqual([]);
  });
  it('makes short ids and has the fair-use limits and texts', () => {
    expect(newCounterId()).toMatch(/^[a-z0-9]{6}$/);
    expect(LIMITS.basicCounters).toBe(25);
    expect(createTranslator('fr')('ct.template.members', { count: '{count}' })).toBe('Membres : {count}');
  });
});
