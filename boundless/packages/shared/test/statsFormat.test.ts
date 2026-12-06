import { describe, it, expect } from 'vitest';
import { compactNumber, groupedNumber, hoursText, hourBucket, parseStatsCommand, queryPrefixOf } from '../src/statsFormat';

describe('stats number text', () => {
  it('shortens counts like the pictures show them', () => {
    expect([0, 769, 999, 1000, 4020, 7800, 12_000, 125_400, 1_200_000].map(compactNumber)).toEqual(['0', '769', '999', '1k', '4.02k', '7.8k', '12k', '125k', '1.2M']);
    expect(compactNumber(-5)).toBe('0');
  });
  it('groups thousands and turns seconds into hours', () => {
    expect(groupedNumber(1262)).toBe('1,262');
    expect(hoursText(0)).toBe('0');
    expect(hoursText(0.85 * 3600)).toBe('0.85');
    expect(hoursText(12.5 * 3600)).toBe('12.5');
  });
  it('counts in whole UTC hours', () => {
    expect(hourBucket(Date.UTC(2026, 11, 5, 14, 59, 59))).toBe(Date.UTC(2026, 11, 5, 14));
  });
});

describe('stats text commands', () => {
  it('uses the prefix with a question mark, in any capitalization', () => {
    expect(queryPrefixOf('b')).toBe('b?');
    expect(queryPrefixOf('b?')).toBe('b?');
    expect(queryPrefixOf('!')).toBe('!?');
    expect(parseStatsCommand('b?server', 'b')).toEqual({ kind: 'server', args: [] });
    expect(parseStatsCommand('B?U <@123456789012345678>', 'b')).toEqual({ kind: 'user', args: ['<@123456789012345678>'] });
    expect(parseStatsCommand('B?LeaderBoard', 'b?')?.kind).toBe('leaderboard');
  });
  it('ignores everything else', () => {
    expect(parseStatsCommand('b leaderboard', 'b')).toBeNull();
    expect(parseStatsCommand('b?nonsense', 'b')).toBeNull();
    expect(parseStatsCommand('hello b?server', 'b')).toBeNull();
    expect(parseStatsCommand('b?', 'b')).toBeNull();
  });
});
