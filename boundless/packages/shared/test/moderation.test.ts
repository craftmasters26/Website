import { describe, expect, it } from 'vitest';
import {
  LOCK_BITS,
  MOD_LIMITS,
  checkDuration,
  cleanHttpsUrl,
  cleanText,
  computeLockOverwrite,
  formatDuration,
  moderationBlock,
  parseDuration,
  parseEvidence,
  selectPurgeTargets,
  type MemberFacts,
  type PurgeMessage,
} from '../src/moderation';

const m = (userId: string, highestRole: number | null, isOwner = false): MemberFacts => ({ userId, isOwner, highestRole });
const NOW = 1_700_000_000_000;
const msg = (id: string, over: Partial<PurgeMessage> = {}): PurgeMessage => ({ id, authorId: 'u1', authorIsBot: false, content: 'hello', attachmentCount: 0, pinned: false, createdAt: NOW - 1000, ...over });

describe('durations', () => {
  it('parses units and combinations, and refuses everything else', () => {
    expect(parseDuration('30m')).toBe(30 * 60_000);
    expect(parseDuration('1d12h')).toBe(36 * 3600_000);
    expect(parseDuration(' 2 w ')).toBe(14 * 86_400_000);
    for (const bad of ['', '0m', '-5m', '10', 'm', '1.5h', '5x', '1d 2']) expect(parseDuration(bad)).toBeNull();
  });
  it('formats with at most two units and checks the range', () => {
    expect(formatDuration(90_061_000)).toBe('1d 1h');
    expect(formatDuration(45_000)).toBe('45s');
    expect(checkDuration('30s', MOD_LIMITS.timeoutMinMs, MOD_LIMITS.timeoutMaxMs)).toEqual({ ok: false, reason: 'range' });
    expect(checkDuration('29d', MOD_LIMITS.timeoutMinMs, MOD_LIMITS.timeoutMaxMs)).toEqual({ ok: false, reason: 'range' });
    expect(checkDuration('28d', MOD_LIMITS.timeoutMinMs, MOD_LIMITS.timeoutMaxMs)).toEqual({ ok: true, ms: MOD_LIMITS.timeoutMaxMs });
    expect(checkDuration('soon', 1, 2)).toEqual({ ok: false, reason: 'invalid' });
  });
});

describe('text and links', () => {
  it('only lets https links without credentials through', () => {
    expect(cleanHttpsUrl('https://example.com/a', 300)).toBe('https://example.com/a');
    for (const bad of ['http://example.com', 'javascript:alert(1)', 'https://user:pw@example.com', 'https://localhost', 'not a url', 'https://example.com/' + 'a'.repeat(300)]) expect(cleanHttpsUrl(bad, 300)).toBeNull();
  });
  it('evidence: up to three links, and one bad piece refuses the whole list', () => {
    expect(parseEvidence('')).toEqual([]);
    expect(parseEvidence('https://a.example/x https://b.example/y')).toHaveLength(2);
    expect(parseEvidence('https://a.example/x nope')).toBeNull();
    expect(parseEvidence('https://a.example https://b.example https://c.example https://d.example')).toBeNull();
  });
  it('cleans reasons: control characters out, cut to size, empty becomes null', () => {
    expect(cleanText('  spam\u0000\u0007 here ', 50)).toBe('spam here');
    expect(cleanText('x'.repeat(500), MOD_LIMITS.reasonMax)).toHaveLength(MOD_LIMITS.reasonMax);
    expect(cleanText('   ', 10)).toBeNull();
  });
});

describe('who may act on whom', () => {
  const actor = m('a', 10);
  const bot = m('b', 20);
  const opts = { needsMember: true, needsBot: true };
  it('blocks self, the bot and the owner first', () => {
    expect(moderationBlock(actor, m('a', 10), bot, opts)).toBe('self');
    expect(moderationBlock(actor, m('b', 20), bot, opts)).toBe('bot');
    expect(moderationBlock(actor, m('o', 99, true), bot, opts)).toBe('owner');
  });
  it('needs a higher role than the target, for the actor and for the bot', () => {
    expect(moderationBlock(actor, m('t', 10), bot, opts)).toBe('hierarchy');
    expect(moderationBlock(actor, m('t', 11), bot, opts)).toBe('hierarchy');
    expect(moderationBlock(actor, m('t', 5), m('b', 5), opts)).toBe('bot_hierarchy');
    expect(moderationBlock(actor, m('t', 5), bot, opts)).toBeNull();
  });
  it('the owner outranks every role but the bot still has to', () => {
    const owner = m('own', 0, true);
    expect(moderationBlock(owner, m('t', 15), bot, opts)).toBeNull();
    expect(moderationBlock(owner, m('t', 25), bot, opts)).toBe('bot_hierarchy');
  });
  it('a user who left: bans work, member-only actions do not', () => {
    expect(moderationBlock(actor, m('t', null), bot, { needsMember: false, needsBot: true })).toBeNull();
    expect(moderationBlock(actor, m('t', null), bot, opts)).toBe('not_member');
  });
});

describe('purge selection', () => {
  it('applies every filter, skips pinned, and counts messages too old to bulk delete', () => {
    const list = [
      msg('1'),
      msg('2', { pinned: true }),
      msg('3', { authorId: 'u2', content: 'Buy at https://spam.example' }),
      msg('4', { authorIsBot: true, authorId: 'bot' }),
      msg('5', { createdAt: NOW - MOD_LIMITS.bulkDeleteMaxAgeMs - 1 }),
      msg('6', { attachmentCount: 1 }),
    ];
    expect(selectPurgeTargets(list, {}, 50, NOW)).toEqual({ ids: ['1', '3', '4', '6'], skippedOld: 1 });
    expect(selectPurgeTargets(list, { userId: 'u2' }, 50, NOW).ids).toEqual(['3']);
    expect(selectPurgeTargets(list, { botsOnly: true }, 50, NOW).ids).toEqual(['4']);
    expect(selectPurgeTargets(list, { hasLinks: true }, 50, NOW).ids).toEqual(['3']);
    expect(selectPurgeTargets(list, { hasAttachments: true }, 50, NOW).ids).toEqual(['6']);
    expect(selectPurgeTargets(list, { contains: 'BUY', hasLinks: true }, 50, NOW).ids).toEqual(['3']);
    expect(selectPurgeTargets(list, {}, 2, NOW).ids).toEqual(['1', '3']);
  });
});

describe('channel lock', () => {
  it('lock adds the deny bits and keeps what was set; unlock removes only those', () => {
    const before = { allow: String(1n << 10n), deny: String(1n << 20n) };
    const locked = computeLockOverwrite(before, true);
    expect(BigInt(locked.deny) & LOCK_BITS).toBe(LOCK_BITS);
    expect(BigInt(locked.deny) & (1n << 20n)).toBe(1n << 20n);
    expect(locked.allow).toBe(before.allow);
    const back = computeLockOverwrite(locked, false);
    expect(back).toEqual(before);
    expect(computeLockOverwrite(null, false)).toEqual({ allow: '0', deny: '0' });
  });
  it('a lock removes an explicit allow of the same permission, so it cannot stay open', () => {
    const res = computeLockOverwrite({ allow: String(1n << 11n), deny: '0' }, true);
    expect(BigInt(res.allow) & (1n << 11n)).toBe(0n);
  });
});
