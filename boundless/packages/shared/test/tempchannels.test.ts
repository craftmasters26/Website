import { describe, expect, it } from 'vitest';
import { FALLBACK_TEMP_NAME, TEMP_CHANNEL_LIMITS, clampUserLimit, encodeTempRecord, normalizeTempGenerators, parseTempRecord, pickNextOwner, renderTempName, sanitizeChannelName, validateTempTemplate } from '../src/tempchannels';

describe('temporary channel names', () => {
  it('fills {user} and {count}', () => {
    expect(renderTempName("{user}'s room #{count}", { user: 'Ana', count: 3 })).toBe("Ana's room #3");
  });
  it('cleans control characters, line breaks and length', () => {
    expect(sanitizeChannelName('a\nb\u202ec   d')).toBe('a b c d');
    expect([...(sanitizeChannelName('x'.repeat(300)) ?? '')].length).toBe(TEMP_CHANNEL_LIMITS.nameMax);
    expect(sanitizeChannelName(' \n\u200b ')).toBeNull();
    expect(renderTempName('{user}', { user: '\n', count: 1 })).toBe('member');
    expect(renderTempName('   ', { user: 'A', count: 1 })).toBe(FALLBACK_TEMP_NAME);
  });
  it('validates templates', () => {
    expect(validateTempTemplate('{user} {count}')).toEqual([]);
    expect(validateTempTemplate('')).toEqual(['empty']);
    expect(validateTempTemplate('{name}')).toEqual(['unknown_placeholder']);
    expect(validateTempTemplate('x'.repeat(91))).toEqual(['too_long']);
  });
  it('clamps the user limit to Discord range', () => {
    expect([clampUserLimit(-4), clampUserLimit(5.9), clampUserLimit(500), clampUserLimit(NaN)]).toEqual([0, 5, 99, 0]);
  });
});

describe('records and owners', () => {
  it('round-trips a record and rejects garbage', () => {
    const r = { channelId: '1', ownerId: '2', generatorId: 'abc123', createdAt: 5 };
    expect(parseTempRecord(encodeTempRecord(r))).toEqual(r);
    expect(parseTempRecord('{"channelId":1}')).toBeNull();
    expect(parseTempRecord('not json')).toBeNull();
    expect(parseTempRecord(null)).toBeNull();
  });
  it('picks the first remaining member as the next owner', () => {
    expect(pickNextOwner(['a', 'b', 'c'], 'a')).toBe('b');
    expect(pickNextOwner(['a'], 'a')).toBeNull();
  });
});

describe('stored generators', () => {
  const g = { id: 'abc123', channelId: '100000000000000021', categoryId: null, template: '{user}', userLimit: 5, createdBy: '100000000000000001', createdAt: 1 };
  it('keeps valid ones, drops duplicates of a channel and broken entries', () => {
    const list = normalizeTempGenerators({ generators: [g, { ...g, id: 'def456' }, { ...g, id: 'ghi789', channelId: '100000000000000022', template: '{bad}' }, { ...g, id: 'jkl234', channelId: '100000000000000023', userLimit: 500 }, 7] });
    expect(list.map((x) => x.id)).toEqual(['abc123', 'jkl234']);
    expect(list[1]?.userLimit).toBe(99);
    expect(normalizeTempGenerators(null)).toEqual([]);
  });
});
