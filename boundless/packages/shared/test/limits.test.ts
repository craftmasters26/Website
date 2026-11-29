import { describe, expect, it } from 'vitest';
import { PrefixConfigSchema, ModuleSchemaRegistry, UsageRegistry, LIMITS, LIMIT_LABELS, clampToLimit, formatUsage, getLimit, limitReachedMessage, registerModuleSchemas } from '../src';

describe('limits', () => {
  it('matches the Section 4 table', () => {
    expect(LIMITS).toMatchObject({
      customCommands: 100, automations: 50, timedMessages: 25, reactionRoleMessages: 100, ticketPanels: 10, ticketPanelEmbeds: 10, ticketIntroEmbeds: 10,
      economyStoreItems: 100, activeGiveaways: 25, activePolls: 25, embedTemplates: 50, starboards: 5, openSuggestions: 200, tempChannelGenerators: 5, basicCounters: 25, socialCounters: 25,
      socialAlertsPerSource: 50, levelRoles: 50, customAchievements: 50, backupsRetained: 10, trustedUsers: 100,
    });
    expect(Object.keys(LIMIT_LABELS).sort()).toEqual(Object.keys(LIMITS).sort());
    expect(getLimit('activePolls')).toBe(25);
  });

  it('reports usage against the limit, using the counter a module registered', async () => {
    const usage = new UsageRegistry();
    let polls = 3;
    usage.register('activePolls', async () => polls);
    const a = await usage.check('g', 'activePolls');
    expect(a).toEqual({ feature: 'activePolls', limit: 25, used: 3, remaining: 22, reached: false });
    expect(formatUsage(a)).toBe('3 / 25');
    polls = 25;
    expect(await usage.check('g', 'activePolls')).toMatchObject({ remaining: 0, reached: true });
  });

  it('fails loudly for unregistered counters and refuses counters for cap settings', async () => {
    const usage = new UsageRegistry();
    await expect(usage.check('g', 'starboards')).rejects.toThrow(/No usage counter/);
    expect(() => usage.register('ticketPanelEmbeds', async () => 0)).toThrow(/cap/);
    usage.register('starboards', async () => 0);
    expect(() => usage.register('starboards', async () => 0)).toThrow(/already registered/);
    expect(clampToLimit('ticketPanelEmbeds', 99)).toBe(10);
    expect(clampToLimit('ticketPanelEmbeds', 0)).toBe(1);
  });

  it('uses plain wording with no upgrade language', () => {
    for (const feature of Object.keys(LIMITS) as Array<keyof typeof LIMITS>) {
      const msg = limitReachedMessage(feature);
      expect(msg).toMatch(/^You reached the maximum of \d+ .+ for this server\.$/);
      expect(msg).not.toMatch(/upgrade|premium|plan|pay|subscribe/i);
    }
  });
});

describe('module schemas from 1D', () => {
  it('prefix: default !, accepts short plain prefixes, rejects unsafe ones', () => {
    expect(PrefixConfigSchema.parse({}).prefix).toBe('!');
    for (const ok of ['b.', '?', '>>', '🙂']) expect(PrefixConfigSchema.safeParse({ prefix: ok }).success).toBe(true);
    for (const bad of ['', 'toolong', 'a b', '`', '@', '/', '#x']) expect(PrefixConfigSchema.safeParse({ prefix: bad }).success).toBe(false);
  });

  it('registerModuleSchemas is idempotent', () => {
    const r = new ModuleSchemaRegistry();
    registerModuleSchemas(r);
    registerModuleSchemas(r);
    expect(r.has('prefix') && r.has('personalizer')).toBe(true);
  });
});
