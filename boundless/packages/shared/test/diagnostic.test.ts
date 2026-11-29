import { describe, expect, it } from 'vitest';
import {
  BACKUP_STALE_MIN_MINUTES,
  DIAGNOSTIC_ISSUE_IDS,
  DISCORD_PERMISSION_BITS as P,
  channelPermissions,
  channelTargets,
  createTranslator,
  defaultGuildConfig,
  fixMessageKey,
  issueMessageKey,
  isFreshJoin,
  missingPermissions,
  pickOnboardingChannel,
  registerModuleSchemas,
  runDiagnostic,
  type DiagnosticFacts,
  type GuildConfig,
} from '../src';

registerModuleSchemas();
const G = '100000000000000001';
const BOT = '300000000000000001';
const ROLE = '400000000000000001';
const CH = '500000000000000001';
const NOW = 1_800_000_000_000;

const ALL = Object.values(P).reduce((a, b) => a | b, 0n);
const healthy = (over: Partial<DiagnosticFacts> = {}): DiagnosticFacts => ({
  now: NOW,
  enabledModules: ['logging'],
  bot: { topRolePosition: 10, permissions: ALL },
  managedRoles: [],
  powerfulRolesAbove: [],
  activeIntents: ['Guilds', 'GuildMembers', 'GuildModeration', 'GuildMessages', 'GuildVoiceStates', 'GuildInvites', 'GuildWebhooks', 'GuildExpressions', 'MessageContent'],
  privilegedApproved: { GuildMembers: true, GuildPresences: true, MessageContent: true },
  channels: [],
  hasLogChannel: true,
  backups: { auto: true, intervalMin: 30, latestAt: NOW - 5 * 60_000 },
  hasSecurityRole: true,
  verification: { enabled: false, configured: false },
  ...over,
});
const ids = (f: DiagnosticFacts) => runDiagnostic(f).map((i) => i.id);

describe('permissions', () => {
  it('lists only what is missing and treats Administrator as everything', () => {
    expect(missingPermissions(P.ManageRoles, ['ManageRoles', 'BanMembers'])).toEqual(['BanMembers']);
    expect(missingPermissions(P.Administrator, ['ManageRoles', 'BanMembers'])).toEqual([]);
  });

  it('applies @everyone, role and member overwrites in Discord order', () => {
    const base = P.ViewChannel | P.SendMessages | P.EmbedLinks;
    const common = { guildId: G, botUserId: BOT, botRoleIds: [ROLE], basePermissions: base };
    // @everyone is denied View, but the bot's role allows it again.
    expect(channelPermissions({ ...common, overwrites: [{ id: G, type: 0, allow: 0n, deny: P.ViewChannel }] }) & P.ViewChannel).toBe(0n);
    expect(channelPermissions({ ...common, overwrites: [{ id: G, type: 0, allow: 0n, deny: P.ViewChannel }, { id: ROLE, type: 0, allow: P.ViewChannel, deny: 0n }] }) & P.ViewChannel).toBe(P.ViewChannel);
    // The member overwrite for the bot wins over its roles.
    expect(channelPermissions({ ...common, overwrites: [{ id: ROLE, type: 0, allow: P.SendMessages, deny: 0n }, { id: BOT, type: 1, allow: 0n, deny: P.SendMessages }] }) & P.SendMessages).toBe(0n);
    // A role the bot does not have changes nothing.
    expect(channelPermissions({ ...common, overwrites: [{ id: '999999999999999999', type: 0, allow: 0n, deny: P.SendMessages }] }) & P.SendMessages).toBe(P.SendMessages);
  });

  it('Administrator ignores overwrites', () => {
    const bits = channelPermissions({ guildId: G, botUserId: BOT, botRoleIds: [], basePermissions: P.Administrator, overwrites: [{ id: G, type: 0, allow: 0n, deny: P.ViewChannel }] });
    expect(bits & P.ViewChannel).toBe(P.ViewChannel);
  });
});

describe('runDiagnostic', () => {
  it('reports nothing for a healthy setup', () => {
    expect(runDiagnostic(healthy())).toEqual([]);
  });

  it('finds a deliberately broken setup, errors first, each with a fix key', () => {
    const broken = healthy({
      enabledModules: ['antinuke', 'backups', 'verification', 'logging'],
      bot: { topRolePosition: 3, permissions: P.ViewAuditLog },
      managedRoles: [{ roleId: ROLE, name: 'Verified', position: 7, module: 'verification', managed: false }],
      powerfulRolesAbove: ['Admin', 'Mods'],
      activeIntents: ['Guilds'],
      privilegedApproved: { GuildMembers: false, GuildPresences: true, MessageContent: true },
      channels: [
        { channelId: CH, module: 'core', needs: ['ViewChannel', 'SendMessages', 'EmbedLinks'], exists: false, permissions: null },
        { channelId: '500000000000000002', module: 'logging', needs: ['ViewChannel', 'SendMessages', 'EmbedLinks'], exists: true, permissions: P.ViewChannel },
      ],
      hasLogChannel: false,
      backups: { auto: false, intervalMin: 30, latestAt: null },
      hasSecurityRole: false,
      verification: { enabled: true, configured: false },
    });
    const issues = runDiagnostic(broken);
    const found = new Set(issues.map((i) => i.id));
    for (const id of ['roles_above_bot', 'danger_above_bot', 'missing_permissions', 'missing_intents', 'intent_not_approved', 'channel_missing', 'channel_no_access', 'no_log_channel', 'verification_incomplete', 'backup_none', 'backup_auto_off', 'no_security_role'] as const) {
      expect(found.has(id), id).toBe(true);
    }
    // Severity order: every error before every warning before every note.
    const rank = { error: 0, warning: 1, info: 2 } as const;
    const ranks = issues.map((i) => rank[i.severity]);
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    // The role names and the missing permission names reach the message variables.
    expect(issues.find((i) => i.id === 'roles_above_bot')!.vars.roles).toContain('Verified');
    expect(issues.find((i) => i.id === 'missing_permissions' && i.module === 'antinuke')!.vars.permissions).toContain('Ban Members');
    expect(issues.find((i) => i.id === 'channel_no_access')!.vars.permissions).toBe('Send Messages, Embed Links');
  });

  it('a missing channel of a protected module is an error, of an ordinary module a warning', () => {
    const base = healthy({ enabledModules: ['tickets', 'antinuke', 'backups'], backups: { auto: true, intervalMin: 30, latestAt: NOW } });
    const probe = (module: string) => ({ channelId: CH, module, needs: ['ViewChannel' as const], exists: false, permissions: null });
    expect(runDiagnostic({ ...base, channels: [probe('tickets')] }).find((i) => i.id === 'channel_missing')!.severity).toBe('warning');
    expect(runDiagnostic({ ...base, channels: [probe('antinuke')] }).find((i) => i.id === 'channel_missing')!.severity).toBe('error');
  });

  it('skips role and permission checks when the bot cannot be read', () => {
    const got = ids(healthy({ bot: null, enabledModules: ['antinuke'] }));
    expect(got).toContain('cannot_inspect');
    expect(got).not.toContain('missing_permissions');
  });

  it('only counts intents of modules that are on', () => {
    expect(ids(healthy({ enabledModules: ['polls'], activeIntents: ['Guilds'] }))).toEqual([]);
    expect(ids(healthy({ enabledModules: ['xp'], activeIntents: ['Guilds'] }))).toContain('missing_intents');
  });

  it('backup freshness: fresh is fine, old is stale, short intervals keep a one-hour floor', () => {
    const on = (latestAt: number | null, intervalMin = 30) => healthy({ enabledModules: ['backups'], backups: { auto: true, intervalMin, latestAt } });
    expect(ids(on(NOW - 60 * 60_000))).toEqual([]); // 1 h old, interval 30 min: under 3 intervals
    expect(ids(on(NOW - 100 * 60_000))).toContain('backup_stale');
    expect(ids(on(NOW - (BACKUP_STALE_MIN_MINUTES - 5) * 60_000, 5))).toEqual([]); // 5-min interval: floor of 60 min
    expect(ids(on(NOW - (BACKUP_STALE_MIN_MINUTES + 5) * 60_000, 5))).toContain('backup_stale');
    expect(ids(on(null))).toEqual(['backup_none']);
    // With anti-nuke on, a missing backup is an error because restore depends on it.
    expect(runDiagnostic(healthy({ enabledModules: ['antinuke', 'backups'], backups: { auto: true, intervalMin: 30, latestAt: null } })).find((i) => i.id === 'backup_none')!.severity).toBe('error');
  });

  it('every issue id has a message and a fix in all four languages', () => {
    for (const lang of ['en', 'fr', 'es', 'de']) {
      const t = createTranslator(lang);
      for (const id of DIAGNOSTIC_ISSUE_IDS) {
        expect(t(issueMessageKey(id)).length, `${lang} ${id}`).toBeGreaterThan(10);
        expect(t(fixMessageKey(id)).length, `${lang} fix ${id}`).toBeGreaterThan(10);
      }
    }
  });
});

describe('channelTargets', () => {
  const cfg = (): GuildConfig => defaultGuildConfig(G);
  it('lists the main log channel, enabled log routes and the verification channel, and skips modules that are off', () => {
    const c = cfg();
    c.core.logChannelId = CH;
    c.modules.logging!.enabled = true;
    c.modules.logging!.config = { categories: { bans: { enabled: true, channelId: '500000000000000002' }, voice: { enabled: false, channelId: '500000000000000003' } } };
    c.modules.verification!.enabled = true;
    c.modules.verification!.config = { channelId: '500000000000000004' };
    c.modules.tickets!.config = { logChannelId: '500000000000000005' }; // tickets is off
    const t = channelTargets(c);
    expect(t.map((x) => `${x.module}:${x.channelId.slice(-1)}`).sort()).toEqual(['core:1', 'logging:2', 'verification:4']);
    expect(t.find((x) => x.module === 'verification')!.needs).toContain('ReadMessageHistory');
  });
});

describe('onboarding helpers', () => {
  it('a join is new only when Discord dates it within the last few minutes', () => {
    expect(isFreshJoin(NOW - 30_000, NOW)).toBe(true);
    expect(isFreshJoin(NOW - 3 * 60 * 60_000, NOW)).toBe(false);
    expect(isFreshJoin(null, NOW)).toBe(false);
    expect(isFreshJoin(undefined, NOW)).toBe(false);
  });

  it('picks the system channel, then a well-known name, then the first usable channel; never one it cannot post in', () => {
    const ch = (id: string, name: string, canPost = true, type = 0, position = 0) => ({ id, name, type, position, canPost });
    const list = [ch('1', 'rules', false), ch('2', 'announcements', true, 5, 4), ch('3', 'general', true, 0, 9), ch('4', 'voice', true, 2)];
    expect(pickOnboardingChannel(list, '2')).toBe('2');
    expect(pickOnboardingChannel(list, '1')).toBe('3'); // system channel unusable -> by name
    expect(pickOnboardingChannel([ch('5', 'random', true, 0, 2), ch('6', 'memes', true, 0, 1)], null)).toBe('6');
    expect(pickOnboardingChannel([ch('7', 'x', false), ch('8', 'voice', true, 2)], null)).toBeNull();
  });
});
