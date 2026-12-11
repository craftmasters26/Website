import { describe, expect, it } from 'vitest';
import {
  DEFAULT_XP_FORMULA,
  LIMITS,
  XP_LIMITS,
  XpConfigSchema,
  applyManual,
  applyMultiplier,
  computeMultiplier,
  effortMultiplier,
  formulaOf,
  isChannelKindAllowed,
  maxLevelOf,
  messageBaseXp,
  voiceRange,
  wordCount,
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

describe('level formula', () => {
  it('keeps the original curve by default and the new curves agree with their own steps', () => {
    expect(DEFAULT_XP_FORMULA).toEqual({ curve: 'classic', multiplier: 1, maxLevel: null });
    for (const curve of ['classic', 'linear', 'quadratic', 'exponential'] as const) {
      const f = { curve, multiplier: 1.5, maxLevel: null };
      for (let l = 0; l <= 80; l++) expect(totalXpForLevel(l + 1, f) - totalXpForLevel(l, f)).toBe(xpToNext(l, f));
      for (const l of [1, 7, 40, 80]) {
        expect(levelFromXp(totalXpForLevel(l, f), f)).toBe(l);
        expect(levelFromXp(totalXpForLevel(l, f) - 1, f)).toBe(l - 1);
      }
      expect(Number.isSafeInteger(totalXpForLevel(XP_LIMITS.maxLevel, f))).toBe(true);
    }
  });

  it('the multiplier scales the steps and the max level caps the level', () => {
    expect(xpToNext(0, { curve: 'classic', multiplier: 2, maxLevel: null })).toBe(200);
    const capped = { curve: 'classic', multiplier: 1, maxLevel: 5 } as const;
    expect(maxLevelOf(capped)).toBe(5);
    expect(levelFromXp(Number.MAX_SAFE_INTEGER, capped)).toBe(5);
    expect(levelProgress(Number.MAX_SAFE_INTEGER, capped).fraction).toBe(1);
    expect(applyManual(0, 'give', 1_000_000, capped)).toBe(totalXpForLevel(5, capped));
  });

  it('reads the formula out of a config', () => {
    expect(formulaOf(normalizeXpConfig({ formula: { curve: 'linear', multiplier: 2, maxLevel: 50 } }))).toEqual({ curve: 'linear', multiplier: 2, maxLevel: 50 });
    expect(formulaOf(normalizeXpConfig({}))).toEqual(DEFAULT_XP_FORMULA);
  });
});

describe('new gain rules', () => {
  const cfg = normalizeXpConfig({ multipliers: { roles: [{ roleId: R1, multiplier: 1.2 }, { roleId: R2, multiplier: 1.5 }], channels: [{ channelId: C1, multiplier: 1.1 }] } });

  it('boosters take the best role unless stacking is on, then they add up', () => {
    expect(computeMultiplier(cfg, [R1, R2], C1)).toBeCloseTo(1.65, 6);
    expect(computeMultiplier({ ...cfg, boosters: { ...cfg.boosters, stack: true } }, [R1, R2], C1)).toBeCloseTo(1.8, 6);
    expect(computeMultiplier({ ...cfg, boosters: { ...cfg.boosters, stack: true } }, [], null)).toBe(1);
  });

  it('the effort booster needs enough words or pictures', () => {
    const on = { effort: { enabled: true, words: 25, images: 3, percent: 10 } };
    expect(effortMultiplier(on, 30, 0)).toBeCloseTo(1.1, 6);
    expect(effortMultiplier(on, 5, 3)).toBeCloseTo(1.1, 6);
    expect(effortMultiplier(on, 5, 1)).toBe(1);
    expect(effortMultiplier({ effort: { ...on.effort, enabled: false } }, 99, 9)).toBe(1);
  });

  it('counts words and pays per word', () => {
    expect(wordCount('  one two   three ')).toBe(3);
    expect(wordCount('   ')).toBe(0);
    expect(messageBaseXp(normalizeXpConfig({ message: { mode: 'perWord', min: 1, max: 2 } }), 5)).toBe(10);
    expect(messageBaseXp(normalizeXpConfig({ message: { min: 15, max: 15 } }), 5)).toBe(15);
  });

  it('allow mode lets only the listed channels earn, and an empty list never silences the server', () => {
    const allow = { ignoredChannels: [C1], ignoredRoles: [], ignoredChannelsMode: 'allow' as const };
    expect(isXpExcluded(allow, [], C1)).toBe(false);
    expect(isXpExcluded(allow, [], U1)).toBe(true);
    expect(isXpExcluded(allow, [], U1, C1)).toBe(false); // its category or parent channel is listed
    expect(isXpExcluded({ ...allow, ignoredChannels: [] }, [], U1)).toBe(false);
    expect(isXpExcluded({ ...allow, ignoredChannelsMode: 'block' as const }, [], C1)).toBe(true);
  });

  it('channel kinds follow the switches', () => {
    const r = normalizeXpConfig({ restrictions: { threads: false, forum: true } });
    expect(isChannelKindAllowed(r, 'thread')).toBe(false);
    expect(isChannelKindAllowed(r, 'forum')).toBe(true);
    expect(isChannelKindAllowed(r, 'text')).toBe(true);
  });

  it('voice uses perMinute give or take 2 until a range is set', () => {
    expect(voiceRange({ perMinute: 10, min: null, max: null })).toEqual({ min: 8, max: 12 });
    expect(voiceRange({ perMinute: 10, min: 15, max: 40 })).toEqual({ min: 15, max: 40 });
    expect(voiceRange({ perMinute: 10, min: 30, max: 5 })).toEqual({ min: 5, max: 30 });
  });

  it('an old stored config still reads, and every new switch starts at a safe default', () => {
    const c = normalizeXpConfig({ message: { min: 1, max: 2 }, voice: { perMinute: 7 } });
    expect(c.reaction.enabled).toBe(false);
    expect(c.autoReset).toBe(false);
    expect(c.firstPlaceRoleId).toBeNull();
    expect(c.highlights.weekly.enabled).toBe(false);
    expect(c.restrictions).toEqual({ threads: true, forum: true, textInVoice: true, slashCommands: false });
    expect(c.management).toEqual({ lockXpCommand: false, lockLeaderboardReset: false });
  });
});

describe('level-up text tags', () => {
  const vars = { user: '<@1>', name: 'Sam', level: 5, xp: 900, server: 'Home', earned: [{ name: 'Veteran', mention: '<@&9>' }] };
  it('fills the Arcane-style tags and the old ones', () => {
    expect(renderLevelUpMessage('{user.mention} / {user.name} / {user.level} / {user.xp}', vars)).toBe('<@1> / Sam / 5 / 900');
    expect(renderLevelUpMessage('{user} {level} {xp} {server}', vars)).toBe('<@1> 5 900 Home');
  });
  it('shows the earned text once per role and nothing without one', () => {
    expect(renderLevelUpMessage('{earned:You earned the {name} or {mention} role!}', vars)).toBe('You earned the Veteran or <@&9> role!');
    expect(renderLevelUpMessage('GG {earned:You earned {name}}', { ...vars, earned: [] })).toBe('GG ');
  });
});
