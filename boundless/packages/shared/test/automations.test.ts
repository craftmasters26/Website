import { describe, expect, it } from 'vitest';
import {
  AUTOMATION_LIMITS,
  compileKeywordMatcher,
  evaluateConditions,
  isPrivateAddress,
  isSafeWebhookUrl,
  newAutomationId,
  nextRun,
  normalizeAutomations,
  renderTemplate,
  validateAutomation,
  type Automation,
} from '../src/automations';
import { LIMITS } from '../src/limits';

const ID = '100000000000000001';
const ROLE = '100000000000000002';
const CH = '100000000000000003';

const base = (over: Partial<Automation> = {}): Automation => ({
  id: 'abc123',
  name: 'Welcome',
  enabled: true,
  trigger: { type: 'memberJoin' },
  conditions: [],
  actions: [{ type: 'sendMessage', target: 'channel', channelId: CH, content: 'Hi {user}', embed: false }],
  cooldownSec: 5,
  createdBy: ID,
  createdAt: 0,
  ...over,
});

describe('validateAutomation', () => {
  it('accepts a valid automation, and a switched-off draft without actions', () => {
    expect(validateAutomation(base())).toEqual([]);
    expect(validateAutomation(base({ enabled: false, actions: [] }))).toEqual([]);
    expect(validateAutomation(base({ enabled: true, actions: [] }))).toContain('actions_empty');
  });

  it('refuses actions that need a member when the trigger has none', () => {
    const sched = base({ trigger: { type: 'schedule', schedule: { kind: 'interval', everyMinutes: 10 } }, actions: [{ type: 'addRole', roleId: ROLE }] });
    expect(validateAutomation(sched)).toContain('action_needs_member');
    const leave = base({ trigger: { type: 'memberLeave' }, actions: [{ type: 'timeout', minutes: 5 }] });
    expect(validateAutomation(leave)).toContain('action_needs_member');
    const dm = base({ trigger: { type: 'schedule', schedule: { kind: 'interval', everyMinutes: 10 } }, actions: [{ type: 'sendMessage', target: 'dm', channelId: null, content: 'x', embed: false }] });
    expect(validateAutomation(dm)).toContain('action_needs_member');
  });

  it('needs an explicit channel when the trigger has none, and refuses channel conditions there', () => {
    const noChannel = base({ actions: [{ type: 'sendMessage', target: 'channel', channelId: null, content: 'x', embed: false }] });
    expect(validateAutomation(noChannel)).toContain('action_needs_channel');
    const keyword = base({ trigger: { type: 'keyword', keywords: ['hi'], match: 'word' }, actions: noChannel.actions });
    expect(validateAutomation(keyword)).toEqual([]);
    expect(validateAutomation(base({ conditions: [{ type: 'channel', mode: 'in', channelIds: [CH] }] }))).toContain('condition_needs_channel');
  });

  it('checks limits and values', () => {
    expect(validateAutomation(base({ name: '' }))).toContain('name');
    expect(validateAutomation(base({ actions: Array.from({ length: 6 }, () => ({ type: 'addRole' as const, roleId: ROLE })) }))).toContain('actions_limit');
    expect(validateAutomation(base({ actions: [{ type: 'timeout', minutes: 99_999 }] }))).toContain('action');
    expect(validateAutomation(base({ trigger: { type: 'schedule', schedule: { kind: 'interval', everyMinutes: 1 } } }))).toContain('schedule');
    expect(validateAutomation(base({ trigger: { type: 'schedule', schedule: { kind: 'daily', time: '25:00', timezone: 'UTC' } } }))).toContain('schedule');
    expect(validateAutomation(base({ trigger: { type: 'schedule', schedule: { kind: 'daily', time: '09:00', timezone: 'Not/AZone' } } }))).toContain('schedule');
    expect(LIMITS.automations).toBe(50);
  });

  it('refuses unsafe webhook addresses', () => {
    const hook = (url: string): Automation => base({ actions: [{ type: 'callWebhook', url, content: 'x' }] });
    expect(validateAutomation(hook('https://example.com/hook'))).toEqual([]);
    for (const bad of ['http://example.com/x', 'https://127.0.0.1/x', 'https://localhost/x', 'https://10.0.0.5/x', 'https://[::1]/x', 'https://user:pw@example.com/x', 'https://example.com:8443/x', 'https://intranet/x', 'https://db.internal/x']) {
      expect(isSafeWebhookUrl(bad)).toBe(false);
    }
    expect(validateAutomation(hook('http://example.com/x'))).toContain('webhook_url');
  });
});

describe('addresses', () => {
  it('flags private, loopback and link-local addresses, including IPv4-mapped IPv6', () => {
    for (const ip of ['10.1.2.3', '127.0.0.1', '169.254.169.254', '172.16.0.1', '172.31.255.1', '192.168.1.1', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:10.0.0.1', '224.0.0.1']) expect(isPrivateAddress(ip)).toBe(true);
    for (const ip of ['8.8.8.8', '172.32.0.1', '1.1.1.1', '2606:4700:4700::1111']) expect(isPrivateAddress(ip)).toBe(false);
  });
});

describe('keywords, conditions, templates', () => {
  it('matches whole words or any text, case-insensitively', () => {
    const word = compileKeywordMatcher(['help', 'café'], 'word');
    expect(word('Please HELP me')).toBe('help');
    expect(word('helpful')).toBeNull();
    expect(word('un café noir')).toBe('café');
    expect(compileKeywordMatcher(['help'], 'contains')('helpful')).toBe('help');
    expect(compileKeywordMatcher(['a.b'], 'word')('axb')).toBeNull();
  });

  it('evaluates role, channel, account age and level conditions', () => {
    const now = 100 * 86_400_000;
    const facts = { roleIds: [ROLE], channelId: CH, accountCreatedAt: now - 10 * 86_400_000, level: 5, now };
    expect(evaluateConditions([{ type: 'role', mode: 'has', roleIds: [ROLE] }, { type: 'channel', mode: 'in', channelIds: [CH] }], facts).ok).toBe(true);
    expect(evaluateConditions([{ type: 'role', mode: 'lacks', roleIds: [ROLE] }], facts)).toEqual({ ok: false, failed: 'role' });
    expect(evaluateConditions([{ type: 'accountAge', minDays: 30, maxDays: null }], facts)).toEqual({ ok: false, failed: 'accountAge' });
    expect(evaluateConditions([{ type: 'level', min: 3, max: 9 }], facts).ok).toBe(true);
    expect(evaluateConditions([{ type: 'level', min: 3, max: null }], { ...facts, level: null })).toEqual({ ok: false, failed: 'level' });
    expect(evaluateConditions([{ type: 'channel', mode: 'notIn', channelIds: [CH] }], { ...facts, channelId: null }).ok).toBe(false);
  });

  it('renders variables and can never ping everyone', () => {
    const out = renderTemplate('Hi {user} ({user.name}) in {server}, level {level} {nope} @everyone @here', { userId: ID, userName: 'Sam', server: 'Hub', level: 7 });
    expect(out).toContain(`<@${ID}>`);
    expect(out).toContain('(Sam) in Hub, level 7 {nope}');
    expect(out).not.toMatch(/@everyone|@here/);
    expect(renderTemplate('{keyword}|{channel}', { keyword: 'x' })).toBe('x|');
    expect(renderTemplate('a'.repeat(50), {}, 10)).toHaveLength(10);
  });
});

describe('nextRun', () => {
  it('counts intervals from the given time', () => {
    expect(nextRun({ kind: 'interval', everyMinutes: 15 }, 1000)).toBe(1000 + 15 * 60_000);
  });

  it('fires daily at the local time of a zone, also across a daylight-saving change', () => {
    const karachi = nextRun({ kind: 'daily', time: '09:00', timezone: 'Asia/Karachi' }, Date.UTC(2026, 10, 4, 0, 0));
    expect(new Date(karachi).toISOString()).toBe('2026-11-04T04:00:00.000Z');
    const afterToday = nextRun({ kind: 'daily', time: '09:00', timezone: 'Asia/Karachi' }, Date.UTC(2026, 10, 4, 5, 0));
    expect(new Date(afterToday).toISOString()).toBe('2026-11-05T04:00:00.000Z');
    const ny = nextRun({ kind: 'daily', time: '09:00', timezone: 'America/New_York' }, Date.UTC(2026, 2, 7, 20, 0)); // the day before US clocks go forward
    expect(new Date(ny).toISOString()).toBe('2026-03-08T13:00:00.000Z');
  });
});

describe('normalizeAutomations', () => {
  it('leaves out invalid and duplicate automations without throwing, and fills defaults', () => {
    const good = { id: 'good11', name: 'A', trigger: { type: 'memberJoin' }, actions: [{ type: 'addRole', roleId: ROLE }] };
    const list = normalizeAutomations({ automations: [good, { ...good }, { id: 'bad', name: '' }, 'junk', null, { ...good, id: 'draft1', enabled: false, actions: [] }] });
    expect(list.map((a) => a.id)).toEqual(['good11', 'draft1']);
    expect(list[0]!.cooldownSec).toBe(AUTOMATION_LIMITS.defaultCooldownSec);
    expect(normalizeAutomations(undefined)).toEqual([]);
    expect(newAutomationId(() => 0.5)).toMatch(/^[a-z0-9]{6}$/);
  });
});
