import { describe, expect, it } from 'vitest';
import {
  BUILTIN_ACHIEVEMENTS, EMPTY_ACHIEVEMENT_STATS, activeAchievements, dayNumber, decideBoardAction, starboardEmojiKey, emojiKeyFromRaw, nextStreak, newlyUnlocked, normalizeAchievementsConfig,
  normalizeBoards, parseEmojiInput, progressPercent, slugifyAchievementId, validateBoard, validateCustomAchievement, LIMITS, boardLine,
} from '../src';

const CH = '400000000000000001';
const DAY = 86_400_000;

describe('achievements rules', () => {
  it('built-in ids are unique and follow stat_threshold', () => {
    const ids = BUILTIN_ACHIEVEMENTS.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('level_10');
  });
  it('unlocks everything reached and nothing already unlocked', () => {
    const defs = activeAchievements(normalizeAchievementsConfig({}));
    const got = newlyUnlocked(defs, { ...EMPTY_ACHIEVEMENT_STATS, level: 12 }, new Set(['level_5'])).map((d) => d.id);
    expect(got).toEqual(['level_10']);
  });
  it('turned-off built-ins and custom ones are respected', () => {
    const cfg = normalizeAchievementsConfig({ disabled: ['messages_1'], custom: [{ id: 'vip', name: 'VIP', description: 'Be a VIP', stat: 'level', threshold: 3 }] });
    const defs = activeAchievements(cfg);
    expect(defs.some((d) => d.id === 'messages_1')).toBe(false);
    expect(newlyUnlocked(defs, { ...EMPTY_ACHIEVEMENT_STATS, level: 3 }, new Set()).map((d) => d.id)).toEqual(['vip']);
  });
  it('a bad config keeps its valid custom achievements and falls back otherwise', () => {
    const cfg = normalizeAchievementsConfig({ announce: 'nonsense', custom: [{ id: 'ok_one', name: 'A', description: 'B', stat: 'streak', threshold: 2 }, { id: 'BAD ID', name: 'x', description: 'y', stat: 'streak', threshold: 1 }] });
    expect(cfg.announce).toBe('channel');
    expect(cfg.custom.map((c) => c.id)).toEqual(['ok_one']);
  });
  it('streak: same day keeps, next day adds, a gap resets', () => {
    const d = dayNumber(10 * DAY);
    expect(nextStreak(null, 0, d)).toBe(1);
    expect(nextStreak(d, 3, d)).toBe(3);
    expect(nextStreak(d, 3, d + 1)).toBe(4);
    expect(nextStreak(d, 3, d + 2)).toBe(1);
  });
  it('custom validation: schema, built-in ids and duplicates', () => {
    expect(validateCustomAchievement({ id: 'level_5', name: 'x', description: 'y', stat: 'level', threshold: 5 }, [])).toEqual({ ok: false, issues: ['builtin'] });
    expect(validateCustomAchievement({ id: 'mine', name: 'x', description: 'y', stat: 'level', threshold: 5 }, [{ id: 'mine' }])).toEqual({ ok: false, issues: ['duplicate'] });
    const bad = validateCustomAchievement({ id: 'mine', name: '', description: 'y', stat: 'level', threshold: 0 }, []);
    expect(bad.ok).toBe(false);
    expect(slugifyAchievementId('Super Fan!')).toBe('super_fan');
    expect(progressPercent({ id: 'a', stat: 'level', threshold: 8, custom: false }, { ...EMPTY_ACHIEVEMENT_STATS, level: 2 })).toBe(25);
  });
});

describe('starboard rules', () => {
  it('reads unicode and custom emoji, and matches the gateway form', () => {
    expect(parseEmojiInput('⭐')?.key).toBe('⭐');
    expect(parseEmojiInput('<:star:123456789012345678>')?.key).toBe('c:123456789012345678');
    expect(parseEmojiInput('hello')).toBeNull();
    expect(emojiKeyFromRaw({ id: '123456789012345678', name: 'star' })).toBe(starboardEmojiKey('<:star:123456789012345678>'));
    expect(emojiKeyFromRaw({ id: null, name: '⭐' })).toBe(starboardEmojiKey('⭐'));
    expect(emojiKeyFromRaw({ id: null, name: '❤️' })).toBe(starboardEmojiKey('❤'));
  });
  it('decides post, update, remove and none', () => {
    const base = { threshold: 3, posted: false, removed: false, removeBelow: true, postedCount: 0 };
    expect(decideBoardAction({ ...base, count: 2 })).toBe('none');
    expect(decideBoardAction({ ...base, count: 3 })).toBe('post');
    expect(decideBoardAction({ ...base, count: 5, posted: true, postedCount: 3 })).toBe('update');
    expect(decideBoardAction({ ...base, count: 5, posted: true, postedCount: 5 })).toBe('none');
    expect(decideBoardAction({ ...base, count: 2, posted: true, postedCount: 3 })).toBe('remove');
    expect(decideBoardAction({ ...base, count: 2, posted: true, postedCount: 3, removeBelow: false })).toBe('update');
    expect(decideBoardAction({ ...base, count: 9, removed: true })).toBe('none');
  });
  it('boards: bad ones are dropped, the limit and unique ids hold, duplicates are refused', () => {
    const good = { id: 'abc12', channelId: CH, emoji: '⭐' };
    const boards = normalizeBoards({ boards: [good, good, { id: 'x', channelId: 'nope', emoji: '⭐' }, ...Array.from({ length: 10 }, (_, i) => ({ id: `id${i}00`, channelId: CH, emoji: '🌟' }))] });
    expect(boards.length).toBe(LIMITS.starboards);
    expect(boards[0]!.threshold).toBe(3);
    expect(validateBoard({ channelId: CH, emoji: '⭐', threshold: 3 }, [boards[0]!])).toEqual(['duplicate']);
    expect(validateBoard({ channelId: 'x', emoji: 'ab', threshold: 0 }, [])).toEqual(['channel', 'emoji', 'threshold']);
    expect(boardLine('⭐', 4, CH)).toBe(`⭐ **4** | <#${CH}>`);
  });
});
