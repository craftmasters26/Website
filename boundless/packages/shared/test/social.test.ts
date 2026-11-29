import { describe, expect, it } from 'vitest';
import {
  CLOSED_BREAKER,
  SOCIAL_RELIABILITY,
  SocialError,
  backoffMs,
  breakerFailure,
  breakerGate,
  breakerSuccess,
  clampSocialMessage,
  diffNewItems,
  emptySourceState,
  isProviderLevel,
  normalizeSourceState,
  parseSourceKey,
  sourceKey,
  sourceStatus,
  toSocialError,
  type SocialItem,
} from '../src/social';

const NOW = 1_700_000_000_000;
const item = (id: string, ageMin: number | null = 5): SocialItem => ({ id, kind: 'post', url: `https://x.test/${id}`, title: id, publishedAt: ageMin === null ? null : NOW - ageMin * 60_000, nsfw: false });

describe('social: sources and messages', () => {
  it('source keys round trip and reject unknown providers', () => {
    expect(parseSourceKey(sourceKey({ provider: 'rss', sourceId: 'https://a.test/feed:8080' }))).toEqual({ provider: 'rss', sourceId: 'https://a.test/feed:8080' });
    expect(parseSourceKey('myspace:x')).toBeNull();
    expect(parseSourceKey('rss:')).toBeNull();
  });
  it('clamps every field to Discord limits', () => {
    const m = clampSocialMessage({ content: 'a'.repeat(5000), embed: { title: 't'.repeat(500), description: 'd'.repeat(9000), footer: 'f'.repeat(3000) } });
    expect(m.content.length).toBe(2000);
    expect(m.embed?.title?.length).toBe(256);
    expect(m.embed?.description?.length).toBe(4000);
    expect(m.embed?.footer?.length).toBe(2048);
  });
});

describe('social: errors and backoff', () => {
  it('blames the provider for network and rate limit errors, the source for the rest', () => {
    expect(isProviderLevel('rate_limited') && isProviderLevel('network') && isProviderLevel('upstream') && isProviderLevel('auth')).toBe(true);
    expect(isProviderLevel('not_found') || isProviderLevel('bad_data')).toBe(false);
    expect(toSocialError(Object.assign(new Error('x'), { name: 'AbortError' })).kind).toBe('network');
    expect(toSocialError(new TypeError('cannot read')).kind).toBe('bad_data');
    expect(toSocialError(new SocialError('not_found', 'gone')).kind).toBe('not_found');
  });
  it('backoff doubles and stops at the maximum', () => {
    const r = () => 0;
    expect(backoffMs(1, r)).toBe(60_000);
    expect(backoffMs(2, r)).toBe(120_000);
    expect(backoffMs(3, r)).toBe(240_000);
    expect(backoffMs(30, r)).toBe(SOCIAL_RELIABILITY.maxBackoffMs);
    expect(backoffMs(1, () => 1)).toBe(66_000);
  });
});

describe('social: circuit breaker', () => {
  it('opens after five provider failures in a row and lets one probe through after the cooldown', () => {
    let b = CLOSED_BREAKER;
    for (let i = 0; i < 4; i++) b = breakerFailure(b, NOW, 'upstream');
    expect(breakerGate(b, NOW).allow).toBe(true);
    b = breakerFailure(b, NOW, 'upstream');
    expect(b.state).toBe('open');
    expect(breakerGate(b, NOW + 1000)).toMatchObject({ allow: false, waitMs: 29_000 });
    const probe = breakerGate(b, NOW + 30_000);
    expect(probe.allow).toBe(true);
    expect(probe.next.state).toBe('half_open');
    expect(breakerGate(probe.next, NOW + 30_001).allow).toBe(false); // only one probe at a time
    expect(breakerGate(probe.next, NOW + 30_000 + SOCIAL_RELIABILITY.breaker.probeTimeoutMs).allow).toBe(true); // a lost probe does not block for ever
  });
  it('a failed probe re-opens for longer; a success closes it fully', () => {
    let b = CLOSED_BREAKER;
    for (let i = 0; i < 5; i++) b = breakerFailure(b, NOW, 'network');
    const first = b.cooldownMs;
    const probe = breakerGate(b, NOW + first).next;
    const again = breakerFailure(probe, NOW + first, 'network');
    expect(again.state).toBe('open');
    expect(again.cooldownMs).toBe(first * 2);
    expect(breakerSuccess()).toEqual(CLOSED_BREAKER);
  });
  it('a failure reported while already open changes nothing', () => {
    let b = CLOSED_BREAKER;
    for (let i = 0; i < 5; i++) b = breakerFailure(b, NOW, 'upstream');
    expect(breakerFailure(b, NOW + 5, 'upstream')).toBe(b);
    expect(breakerFailure(b, NOW + 5, 'rate_limited', 99_000)).toBe(b);
  });
  it('a rate-limit answer opens at once for the time the provider asked (capped)', () => {
    const b = breakerFailure(CLOSED_BREAKER, NOW, 'rate_limited', 120_000);
    expect(b).toMatchObject({ state: 'open', cooldownMs: 120_000 });
    expect(breakerFailure(CLOSED_BREAKER, NOW, 'rate_limited', 99 * 3_600_000).cooldownMs).toBe(SOCIAL_RELIABILITY.breaker.maxCooldownMs);
  });
});

describe('social: what is new', () => {
  it('the first poll only records what exists', () => {
    const d = diffNewItems([item('a'), item('b')], emptySourceState(), NOW);
    expect(d.baseline).toBe(true);
    expect(d.fresh).toEqual([]);
    expect(d.state).toMatchObject({ initialized: true, seen: ['a', 'b'] });
  });
  it('posts only unseen items, oldest first, and never twice', () => {
    const base = diffNewItems([item('a', 30)], emptySourceState(), NOW).state;
    const d = diffNewItems([item('c', 1), item('b', 10), item('a', 30), item('b', 10)], base, NOW);
    expect(d.fresh.map((i) => i.id)).toEqual(['b', 'c']);
    expect(diffNewItems([item('c', 1), item('b', 10)], d.state, NOW).fresh).toEqual([]);
  });
  it('skips items older than two days and caps a burst at the newest five', () => {
    const base = diffNewItems([item('x')], emptySourceState(), NOW).state;
    expect(diffNewItems([item('old', 3 * 24 * 60)], base, NOW).fresh).toEqual([]);
    const burst = Array.from({ length: 9 }, (_, i) => item(`n${i}`, 100 - i)); // n8 is the newest
    const d = diffNewItems(burst, base, NOW);
    expect(d.fresh.map((i) => i.id)).toEqual(['n4', 'n5', 'n6', 'n7', 'n8']);
    expect(d.dropped).toBe(4);
    expect(d.state.seen).toHaveLength(10); // dropped ones count as seen
  });
  it('keeps order for undated items and remembers at most 200 ids; bad stored state is repaired', () => {
    const base = diffNewItems([item('x')], emptySourceState(), NOW).state;
    expect(diffNewItems([item('u1', null), item('u2', null)], base, NOW).fresh.map((i) => i.id)).toEqual(['u1', 'u2']);
    const many = diffNewItems(Array.from({ length: 300 }, (_, i) => item(`i${i}`)), emptySourceState(), NOW);
    expect(many.state.seen).toHaveLength(SOCIAL_RELIABILITY.seenKept);
    expect(normalizeSourceState({ seen: [1, 'ok'], initialized: 'yes', cursor: 5 })).toEqual({ initialized: false, seen: ['ok'] });
  });
  it('status labels', () => {
    expect(sourceStatus('active', 0)).toBe('healthy');
    expect(sourceStatus('active', 3)).toBe('failing');
    expect(sourceStatus('disabled', 0)).toBe('disabled');
  });
});
