import { describe, expect, it } from 'vitest';
import {
  LIMITS,
  XP_LIMITS,
  XpConfigSchema,
  applyManual,
  applyMultiplier,
  computeMultiplier,
  isXpExcluded,
  levelFromXp,
  levelProgress,
  levelRoleChanges,
  messageFingerprint,
  normalizeXpConfig,
  parseXpImport,
  renderLevelUpMessage,
  rollXp,
  totalXpForLevel,
  visibleLength,
  xpToNext,
} from '../src';

const R1 = '111111111111111111';
const R2 = '222222222222222222';
const R3 = '333333333333333333';
const C1 = '444444444444444444';
const U1 = '555555555555555555';

describe('XP curve', () => {
  it('total XP per level always matches the step sizes', () => {
    for (let l = 0; l <= 60; l++) expect(totalXpForLevel(l + 1) - totalXpForLevel(l)).toBe(xpToNext(l));
    expect(xpToNext(0)).toBe(100);
    expect(totalXpForLevel(1)).toBe(100);
  });

  it('finds the exact level at every boundary', () => {
    expect(levelFromXp(0)).toBe(0);
    expect(levelFromXp(99)).toBe(0);
    expect(levelFromXp(100)).toBe(1);
    for (const l of [2, 5, 17, 100, 999]) {
      expect(levelFromXp(totalXpForLevel(l) - 1)).toBe(l - 1);
      expect(levelFromXp(totalXpForLevel(l))).toBe(l);
    }
    expect(levelFromXp(Number.MAX_SAFE_INTEGER)).toBe(XP_LIMITS.maxLevel);
  });

  it('reports progress inside a level', () => {
    const p = levelProgress(totalXpForLevel(3) + 50);
    expect(p.level).toBe(3);
    expect(p.into).toBe(50);
    expect(p.needed).toBe(xpToNext(3));
    expect(p.fraction).toBeCloseTo(50 / xpToNext(3), 6);
  });
});

describe('gains', () => {
  it('rolls inside the range, ends included', () => {
    expect(rollXp(15, 25, () => 0)).toBe(15);
    expect(rollXp(15, 25, () => 0.999999)).toBe(25);
    expect(rollXp(25, 15, () => 0)).toBe(15);
  });

  it('uses the best role multiplier (not the product) and multiplies by the channel', () => {
    const cfg = { multipliers: { roles: [{ roleId: R1, multiplier: 2 }, { roleId: R2, multiplier: 1.5 }], channels: [{ channelId: C1, multiplier: 2 }] } };
    expect(computeMultiplier(cfg, [R1, R2], null)).toBe(2);
    expect(computeMultiplier(cfg, [R2], C1)).toBe(3);
    expect(computeMultiplier(cfg, [], null)).toBe(1);
    expect(computeMultiplier({ multipliers: { roles: [{ roleId: R1, multiplier: 5 }], channels: [{ channelId: C1, multiplier: 5 }] } }, [R1], C1)).toBe(XP_LIMITS.maxMultiplier);
  });

  it('keeps zero at zero, never rounds a gain to nothing, and respects the ceiling', () => {
    expect(applyMultiplier(20, 0)).toBe(0);
    expect(applyMultiplier(0, 3)).toBe(0);
    expect(applyMultiplier(1, 0.1)).toBe(1);
    expect(applyMultiplier(20, 1.5)).toBe(30);
    expect(applyMultiplier(400, 5)).toBe(XP_LIMITS.messageXpCeiling);
  });

  it('excludes by channel, by category and by role', () => {
    const cfg = { ignoredChannels: [C1], ignoredRoles: [R3] };
    expect(isXpExcluded(cfg, [], C1)).toBe(true);
    expect(isXpExcluded(cfg, [], U1, C1)).toBe(true);
    expect(isXpExcluded(cfg, [R3], U1)).toBe(true);
    expect(isXpExcluded(cfg, [R1], U1)).toBe(false);
  });
});

describe('anti-farm helpers', () => {
  it('counts only visible characters', () => {
    expect(visibleLength('  a b \u200B')).toBe(2);
    expect(visibleLength('')).toBe(0);
    expect(visibleLength('héllo')).toBe(5);
  });

  it('fingerprints ignore case and spacing but not content', () => {
    expect(messageFingerprint('Hello   World')).toBe(messageFingerprint(' hello world '));
    expect(messageFingerprint('hello world')).not.toBe(messageFingerprint('hello worlds'));
  });
});

describe('level roles', () => {
  const lr = [{ level: 5, roleId: R1 }, { level: 10, roleId: R2 }, { level: 20, roleId: R3 }];
  it('stack mode keeps every earned role', () => {
    expect(levelRoleChanges(lr, 'stack', 12, [])).toEqual({ add: [R1, R2], remove: [] });
    expect(levelRoleChanges(lr, 'stack', 12, [R1])).toEqual({ add: [R2], remove: [] });
  });
  it('replace mode keeps only the highest and removes only roles the member holds', () => {
    expect(levelRoleChanges(lr, 'replace', 12, [R1])).toEqual({ add: [R2], remove: [R1] });
    expect(levelRoleChanges(lr, 'replace', 12, [])).toEqual({ add: [R2], remove: [] });
  });
  it('takes roles away when the level drops (stack)', () => {
    expect(levelRoleChanges(lr, 'stack', 4, [R1, R2])).toEqual({ add: [], remove: [R1, R2] });
  });
});

describe('settings', () => {
  it('falls back to defaults for garbage and fixes max below min', () => {
    expect(normalizeXpConfig('nope').message.min).toBe(15);
    expect(normalizeXpConfig({ message: { min: 50, max: 10 } }).message.max).toBe(50);
    expect(normalizeXpConfig(undefined).levelUp.mode).toBe('channel');
  });
  it('refuses more level roles than the fair-use limit', () => {
    const many = Array.from({ length: LIMITS.levelRoles + 1 }, (_, i) => ({ level: i + 1, roleId: R1 }));
    expect(XpConfigSchema.safeParse({ levelRoles: many }).success).toBe(false);
    expect(XpConfigSchema.safeParse({ levelRoles: many.slice(0, LIMITS.levelRoles) }).success).toBe(true);
  });
  it('renders the level-up text and leaves unknown names alone', () => {
    expect(renderLevelUpMessage('{user} hit {level} in {server} ({xp}) {nope}', { user: '<@1>', level: 7, xp: 900, server: 'S' })).toBe('<@1> hit 7 in S (900) {nope}');
  });
});

describe('manual tools and import', () => {
  it('never goes below zero or above the last level', () => {
    expect(applyManual(100, 'remove', 500)).toBe(0);
    expect(applyManual(100, 'give', 50)).toBe(150);
    expect(applyManual(100, 'set', 40)).toBe(40);
    expect(applyManual(0, 'give', 10 * XP_LIMITS.manualMax)).toBe(XP_LIMITS.manualMax);
  });
  it('reads CSV with a header and skips bad rows', () => {
    const r = parseXpImport(`userId,xp\n${U1},4000\nnot-an-id,5\n${R1};250\n${U1},4100`);
    expect(r.rows).toEqual([{ userId: U1, xp: 4100 }, { userId: R1, xp: 250 }]);
    expect(r.skipped).toBe(1);
  });
  it('reads both JSON shapes and survives broken JSON', () => {
    expect(parseXpImport(`[{"userId":"${U1}","xp":9}]`).rows).toEqual([{ userId: U1, xp: 9 }]);
    expect(parseXpImport(`{"${R2}": 77}`).rows).toEqual([{ userId: R2, xp: 77 }]);
    expect(parseXpImport('[{oops').rows).toEqual([]);
  });
  it('cuts an import at the row limit and says so', () => {
    const lines = Array.from({ length: XP_LIMITS.importMaxRows + 3 }, (_, i) => `${String(100000000000000000n + BigInt(i))},1`).join('\n');
    const r = parseXpImport(lines);
    expect(r.rows).toHaveLength(XP_LIMITS.importMaxRows);
    expect(r.truncated).toBe(true);
  });
});
