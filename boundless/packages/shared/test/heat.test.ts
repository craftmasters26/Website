import { describe, expect, it } from 'vitest';
import {
  AutoModConfigSchema,
  DEFAULT_HEAT_CONFIG,
  addHeat,
  contributionsFor,
  countLetters,
  decayHeat,
  decidingContribution,
  defaultHeatFilters,
  heatTtlMs,
  isOverheated,
  isSuspicious,
  normalizeHeatConfig,
  normalizeHeatFilters,
  similarity,
  timeoutMinutesFor,
  totalHeat,
  type HeatHistory,
  type HeatMessageFacts,
} from '../src';

const S = { maxHeat: 100, degradationPerSec: 5 };
const facts = (over: Partial<HeatMessageFacts> = {}): HeatMessageFacts => ({
  content: 'hello there',
  mentionedUserCount: 0,
  mentionedRoleCount: 0,
  mentionsEveryone: false,
  embedCount: 0,
  imageCount: 0,
  fileCount: 0,
  stickerCount: 0,
  hasLinks: false,
  hasInvite: false,
  suspicious: false,
  ...over,
});
const history = (over: Partial<HeatHistory> = {}): HeatHistory => ({ previousContent: null, channelMessagesLastHour: 100, pingsLastHour: 0, ...over });

describe('heat and cooling', () => {
  it('cools by degradation percent of the maximum per second', () => {
    expect(decayHeat({ heat: 50, at: 0 }, 4000, S).heat).toBe(30);
    expect(decayHeat({ heat: 50, at: 0 }, 60_000, S).heat).toBe(0);
    expect(decayHeat({ heat: 0, at: 0 }, 5000, S)).toEqual({ heat: 0, at: 5000 });
  });
  it('adds on top of cooled heat and caps at twice the maximum', () => {
    expect(addHeat({ heat: 50, at: 0 }, 20, 2000, S).heat).toBe(60);
    expect(addHeat(null, 5000, 0, S).heat).toBe(200);
  });
  it('a degradation of 0 never cools', () => {
    expect(decayHeat({ heat: 40, at: 0 }, 99_999, { maxHeat: 100, degradationPerSec: 0 }).heat).toBe(40);
  });
  it('overheats at the maximum', () => {
    expect(isOverheated(99.9, S)).toBe(false);
    expect(isOverheated(100, S)).toBe(true);
  });
  it('keeps the stored value until it would have cooled', () => {
    expect(heatTtlMs({ heat: 100, at: 0 }, S)).toBe(20_000 + 60_000);
  });
});

describe('timeouts', () => {
  const t = { enabled: true, regularMinutes: 1, capMinutes: 11, multiply: true, multiplierPercent: 200 };
  it('uses the filter duration, else the automatic one', () => {
    expect(timeoutMinutesFor({ durationMinutes: 30 }, t, 0)).toBe(30);
    expect(timeoutMinutesFor({ durationMinutes: 0 }, t, 0)).toBe(1);
    expect(timeoutMinutesFor({ durationMinutes: 0, isCaps: true }, t, 0)).toBe(11);
  });
  it('multiplies repeats and stays within Discord limits', () => {
    expect(timeoutMinutesFor({ durationMinutes: 0 }, t, 3)).toBe(8);
    expect(timeoutMinutesFor({ durationMinutes: 40_000 }, t, 5)).toBe(40_320);
    expect(timeoutMinutesFor({ durationMinutes: 0 }, { ...t, multiply: false }, 5)).toBe(1);
  });
});

describe('measuring', () => {
  it('similarity ignores case and spacing', () => {
    expect(similarity('Buy NITRO now', 'buy  nitro   now')).toBe(1);
    expect(similarity('hello world', 'completely different')).toBeLessThan(0.3);
    expect(similarity('free nitro here', 'free nitro here!')).toBeGreaterThan(0.8);
  });
  it('counts letters without links and mentions', () => {
    expect(countLetters('ABc https://Example.com <@123456789012345678>')).toEqual({ lower: 1, upper: 2 });
  });
  it('judges suspicious members', () => {
    expect(isSuspicious({ accountAgeDays: 1, hasDefaultAvatar: false, memberAgeDays: 30 })).toBe(true);
    expect(isSuspicious({ accountAgeDays: 400, hasDefaultAvatar: true, memberAgeDays: 0 })).toBe(false);
    expect(isSuspicious({ accountAgeDays: 10, hasDefaultAvatar: true, memberAgeDays: 1 })).toBe(true);
  });
});

describe('filters', () => {
  const on = (patch: (f: ReturnType<typeof defaultHeatFilters>) => void) => {
    const f = defaultHeatFilters();
    patch(f);
    return f;
  };
  it('adds nothing when every filter is off', () => {
    const f = on((x) => {
      x.regularMessage.enabled = false;
      x.similarMessage.enabled = false;
      x.mentions.enabled = false;
      x.attachments.enabled = false;
    });
    expect(contributionsFor(facts({ content: 'AAAA\n\n😀😀', mentionedUserCount: 5 }), history(), f)).toEqual([]);
  });
  it('similar message needs a previous message that is alike enough', () => {
    const f = defaultHeatFilters();
    f.regularMessage.enabled = false;
    expect(contributionsFor(facts({ content: 'spam spam spam' }), history({ previousContent: 'spam spam spam' }), f).map((c) => c.filter)).toEqual(['similarMessage']);
    expect(contributionsFor(facts({ content: 'spam spam spam' }), history({ previousContent: 'totally else' }), f)).toEqual([]);
    expect(contributionsFor(facts({ content: 'spam spam spam' }), history(), f)).toEqual([]);
  });
  it('multiplies per emoji, per new line and per mention', () => {
    const f = on((x) => {
      x.regularMessage.enabled = false;
      x.similarMessage.enabled = false;
      x.emojis.enabled = true;
      x.newLines.enabled = true;
    });
    const list = contributionsFor(facts({ content: 'a\nb\nc 😀😀', mentionedUserCount: 2 }), history(), f);
    expect(Object.fromEntries(list.map((c) => [c.filter, c.heat]))).toEqual({ emojis: 18, newLines: 10, mentions: 30 });
  });
  it('characters: heat per letter, shouting uses the CAP timeout', () => {
    const f = on((x) => {
      x.regularMessage.enabled = false;
      x.characters.enabled = true;
    });
    const [c] = contributionsFor(facts({ content: 'HELLO' }), history(), f);
    expect(c?.heat).toBeCloseTo(0.6);
    expect(c?.isCaps).toBe(true);
    expect(contributionsFor(facts({ content: 'hello' }), history(), f)[0]?.isCaps).toBe(false);
  });
  it('the hourly ping cap punishes at once', () => {
    const f = on((x) => {
      x.regularMessage.enabled = false;
      x.mentions.user.enabled = false;
    });
    const list = contributionsFor(facts({ mentionedUserCount: 1 }), history({ pingsLastHour: 21 }), f);
    expect(decidingContribution(list)?.immediate).toBe(true);
    expect(contributionsFor(facts({ mentionedUserCount: 1 }), history({ pingsLastHour: 20 }), f)).toEqual([]);
  });
  it('quiet channels and suspicious members', () => {
    const f = on((x) => {
      x.regularMessage.enabled = false;
      x.inactiveChannel.enabled = true;
      x.suspicion.enabled = true;
    });
    expect(contributionsFor(facts({ suspicious: true }), history({ channelMessagesLastHour: 3 }), f).map((c) => c.filter).sort()).toEqual(['inactiveChannel', 'suspicion']);
    expect(contributionsFor(facts(), history({ channelMessagesLastHour: 11 }), f)).toEqual([]);
  });
  it('attachments and invites', () => {
    const f = on((x) => {
      x.regularMessage.enabled = false;
      x.similarMessage.enabled = false;
      x.inviteLinks.enabled = true;
    });
    const list = contributionsFor(facts({ imageCount: 2, hasLinks: true, hasInvite: true }), history(), f);
    expect(Object.fromEntries(list.map((c) => [c.filter, c.heat]))).toEqual({ attachments: 50, inviteLinks: 100 });
    expect(totalHeat(list)).toBe(150);
  });
  it('the hottest filter decides the punishment', () => {
    const list = [
      { filter: 'emojis', heat: 9, action: 'timeout', durationMinutes: 0 },
      { filter: 'inviteLinks', heat: 100, action: 'ban', durationMinutes: 0 },
    ] as const;
    expect(decidingContribution(list)?.filter).toBe('inviteLinks');
    expect(decidingContribution([])).toBeNull();
  });
});

describe('settings', () => {
  it('normalizes garbage into defaults', () => {
    expect(normalizeHeatConfig(null)).toEqual(DEFAULT_HEAT_CONFIG);
    const c = normalizeHeatConfig({ mode: 'nope', heat: { maxHeat: 5, degradationPerSec: -3 }, filters: { similarMessage: { ratio: 7, heat: 'x' }, mentions: { hourCap: 0 } } });
    expect(c.mode).toBe('ladder');
    expect(c.heat.maxHeat).toBe(10);
    expect(c.heat.degradationPerSec).toBe(0);
    expect(c.filters.similarMessage.ratio).toBe(1);
    expect(c.filters.similarMessage.heat).toBe(22);
    expect(c.filters.mentions.hourCap).toBe(1);
  });
  it('the zod schema fills every default and agrees with the normalizer', () => {
    const parsed = AutoModConfigSchema.parse({});
    expect(parsed.mode).toBe('ladder');
    expect(parsed.filters).toEqual(defaultHeatFilters());
    expect(normalizeHeatFilters(parsed.filters)).toEqual(parsed.filters);
    expect(parsed.heat).toEqual(DEFAULT_HEAT_CONFIG.heat);
    expect(parsed.autoLockdown).toEqual(DEFAULT_HEAT_CONFIG.autoLockdown);
  });
  it('the zod schema rejects out-of-range values', () => {
    expect(AutoModConfigSchema.safeParse({ heat: { maxHeat: 5 } }).success).toBe(false);
    expect(AutoModConfigSchema.safeParse({ filters: { emojis: { action: 'explode' } } }).success).toBe(false);
    expect(AutoModConfigSchema.safeParse({ mode: 'heat' }).success).toBe(true);
  });
});
