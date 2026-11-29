import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LADDER,
  addStrikes,
  applyDecay,
  decideLadderAction,
  isRuleWhitelisted,
  nextStep,
  normalizeAutoModSettings,
  normalizeLadder,
  resolveRuleSettings,
  stepFor,
  strikeTtlMs,
  type RuleDefaults,
} from '../src/automod';

const MIN = 60_000;
const ROLE = '111111111111111111';
const CHAN = '222222222222222222';

const defaults: RuleDefaults = { id: 'caps', module: 'automod', enabledByDefault: false, defaultAction: 'ladder', defaultTimeoutMinutes: 10, defaultDeleteMessage: true };

describe('ladder', () => {
  it('picks the highest step at or below the strike count', () => {
    expect(stepFor(1, DEFAULT_LADDER).action).toBe('delete');
    expect(stepFor(2, DEFAULT_LADDER).action).toBe('warn');
    expect(stepFor(4, DEFAULT_LADDER)).toMatchObject({ action: 'timeout', timeoutMinutes: 10 });
    expect(stepFor(6, DEFAULT_LADDER)).toMatchObject({ action: 'timeout', timeoutMinutes: 60 });
    expect(stepFor(7, DEFAULT_LADDER).action).toBe('kick');
    expect(stepFor(99, DEFAULT_LADDER).action).toBe('ban');
  });

  it('only deletes below the first step of a custom ladder', () => {
    const ladder = normalizeLadder([{ strikes: 3, action: 'ban' }]);
    expect(stepFor(1, ladder).action).toBe('delete');
    expect(stepFor(3, ladder).action).toBe('ban');
  });

  it('cleans a ladder: sorted, one step per strike count, bad steps dropped, at most 10', () => {
    const ladder = normalizeLadder([
      { strikes: 5, action: 'kick' },
      { strikes: 2, action: 'warn' },
      { strikes: 2, action: 'timeout', timeoutMinutes: 30 },
      { strikes: 0, action: 'ban' },
      { strikes: 3, action: 'explode' },
      'nonsense',
    ]);
    expect(ladder.map((s) => [s.strikes, s.action])).toEqual([[2, 'timeout'], [5, 'kick']]);
    expect(ladder[0]?.timeoutMinutes).toBe(30);
    const many = normalizeLadder(Array.from({ length: 30 }, (_, i) => ({ strikes: i + 1, action: 'warn' })));
    expect(many).toHaveLength(10);
  });

  it('falls back to the default ladder when nothing usable is given', () => {
    expect(normalizeLadder(undefined)).toEqual([...DEFAULT_LADDER]);
    expect(normalizeLadder([])).toEqual([...DEFAULT_LADDER]);
    expect(normalizeLadder([{ strikes: 'x', action: 'ban' }])).toEqual([...DEFAULT_LADDER]);
  });

  it('finds the next step up, and null at the top', () => {
    expect(nextStep(1, DEFAULT_LADDER)?.strikes).toBe(2);
    expect(nextStep(4, DEFAULT_LADDER)?.strikes).toBe(5);
    expect(nextStep(10, DEFAULT_LADDER)).toBeNull();
  });

  it('a rule with a fixed action ignores the ladder; a ladder rule follows it', () => {
    expect(decideLadderAction({ action: 'ban', timeoutMinutes: 10 }, null, DEFAULT_LADDER)).toEqual({ action: 'ban', timeoutMinutes: 0, viaLadder: false });
    expect(decideLadderAction({ action: 'timeout', timeoutMinutes: 15 }, null, DEFAULT_LADDER)).toEqual({ action: 'timeout', timeoutMinutes: 15, viaLadder: false });
    expect(decideLadderAction({ action: 'ladder', timeoutMinutes: 10 }, 3, DEFAULT_LADDER)).toMatchObject({ action: 'timeout', timeoutMinutes: 10, viaLadder: true });
  });
});

describe('strike decay', () => {
  it('loses one strike per decay step and carries partial time over', () => {
    const start = { count: 4, at: 0 };
    expect(applyDecay(start, 59 * MIN, 60)).toEqual({ count: 4, at: 0 });
    expect(applyDecay(start, 61 * MIN, 60)).toEqual({ count: 3, at: 60 * MIN });
    expect(applyDecay(start, 150 * MIN, 60)).toEqual({ count: 2, at: 120 * MIN });
  });

  it('checking often gives the same answer as checking once', () => {
    let s = { count: 5, at: 0 };
    for (let t = 10; t <= 200; t += 10) s = applyDecay(s, t * MIN, 60);
    expect(s).toEqual(applyDecay({ count: 5, at: 0 }, 200 * MIN, 60));
  });

  it('reaches zero and restarts the clock', () => {
    expect(applyDecay({ count: 2, at: 0 }, 500 * MIN, 60)).toEqual({ count: 0, at: 500 * MIN });
  });

  it('adding strikes decays first, then adds, and caps the count', () => {
    const a = addStrikes(null, 1, 0, 60);
    expect(a).toEqual({ count: 1, at: 0 });
    const b = addStrikes(a, 2, 30 * MIN, 60);
    expect(b).toEqual({ count: 3, at: 0 });
    const c = addStrikes(b, 1, 130 * MIN, 60); // two strikes decayed away
    expect(c).toEqual({ count: 2, at: 120 * MIN });
    expect(addStrikes({ count: 100, at: 0 }, 5, 0, 60).count).toBe(100);
  });

  it('gives the stored count a TTL long enough to decay', () => {
    expect(strikeTtlMs({ count: 3, at: 0 }, 60)).toBe(3 * 60 * MIN + 3_600_000);
  });
});

describe('settings', () => {
  it('turns anything stored into clean settings and never throws', () => {
    expect(normalizeAutoModSettings(undefined).decayMinutes).toBe(720);
    expect(normalizeAutoModSettings('nope').ladder).toHaveLength(6);
    const s = normalizeAutoModSettings({
      decayMinutes: 9_999_999,
      burstWindowSec: -4,
      exemptRoleIds: [ROLE, ROLE, 'bad'],
      logChannelId: 'not-an-id',
      rules: { spam: { enabled: true, strikeWeight: 99, action: 'ban' }, 'Bad Id': { enabled: true }, caps: { action: 'explode' } },
    });
    expect(s.decayMinutes).toBe(43_200);
    expect(s.burstWindowSec).toBe(0);
    expect(s.exemptRoleIds).toEqual([ROLE]);
    expect(s.logChannelId).toBeNull();
    expect(Object.keys(s.rules).sort()).toEqual(['caps', 'spam']);
    expect(s.rules.spam).toEqual({ enabled: true, strikeWeight: 5, action: 'ban' });
    expect(s.rules.caps).toEqual({});
  });

  it('fills a rule from its own defaults, field by field', () => {
    expect(resolveRuleSettings(defaults, undefined)).toEqual({ enabled: false, action: 'ladder', timeoutMinutes: 10, deleteMessage: true, strikeWeight: 1, whitelistRoleIds: [], whitelistChannelIds: [], params: {} });
    const r = resolveRuleSettings(defaults, { enabled: true, action: 'kick', strikeWeight: 2, params: { max: 5 } });
    expect(r).toMatchObject({ enabled: true, action: 'kick', deleteMessage: true, strikeWeight: 2, params: { max: 5 } });
  });

  it('skips whitelisted roles, channels and threads of whitelisted channels', () => {
    const s = { whitelistRoleIds: [ROLE], whitelistChannelIds: [CHAN] };
    expect(isRuleWhitelisted(s, '333333333333333333', null, [ROLE])).toBe(true);
    expect(isRuleWhitelisted(s, CHAN, null, [])).toBe(true);
    expect(isRuleWhitelisted(s, '444444444444444444', CHAN, [])).toBe(true);
    expect(isRuleWhitelisted(s, '444444444444444444', null, [])).toBe(false);
    expect(isRuleWhitelisted({ whitelistRoleIds: [], whitelistChannelIds: [] }, CHAN, null, [ROLE])).toBe(false);
  });
});
