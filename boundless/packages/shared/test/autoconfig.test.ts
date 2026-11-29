import { describe, expect, it } from 'vitest';
import {
  AUTOCONFIG_LEVELS,
  AutoconfigConfigSchema,
  MODULES,
  autoconfigPlan,
  autoconfigVerification,
  describeConfigFields,
  fieldPatch,
  getModule,
  mergeSnapshots,
  moduleSchemas,
  parseFieldInput,
  registerModuleSchemas,
  type AutoconfigSnapshot,
} from '../src';

const U = '100000000000000001';
registerModuleSchemas(); // at import time: `describe` bodies read the schemas while the file is collected, before any beforeAll runs

const snap = (over: Partial<AutoconfigSnapshot> = {}): AutoconfigSnapshot => ({ level: 'balanced', at: 1, by: U, modules: {}, created: { roleIds: [], channelIds: [], securityRoleIds: [] }, ...over });

describe('autoconfig plan', () => {
  it('every patch is valid for its module schema, at every level', () => {
    for (const level of AUTOCONFIG_LEVELS) {
      for (const item of autoconfigPlan(level)) {
        expect(getModule(item.module), `${level}:${item.module}`).toBeDefined();
        const schema = moduleSchemas.get(item.module);
        const merged = { ...schema.parse({}), ...item.patch };
        const res = schema.safeParse(merged);
        expect(res.success, `${level}:${item.module} ${res.success ? '' : JSON.stringify(res.error.issues)}`).toBe(true);
      }
    }
  });

  it('light turns on the protected core, balanced and strict add to it', () => {
    const ids = (l: 'light' | 'balanced' | 'strict') => autoconfigPlan(l).map((p) => p.module);
    for (const m of ['antinuke', 'antiraid', 'botquarantine', 'logging', 'backups']) expect(ids('light')).toContain(m);
    for (const m of ids('light')) expect(ids('balanced')).toContain(m);
    for (const m of ['automod', 'antispam', 'antiwebhook', 'staffguard', 'antiimpersonation']) expect(ids('balanced')).toContain(m);
    expect(ids('strict')).toEqual(ids('balanced'));
  });

  it('presets follow the level and verification gets stricter', () => {
    for (const l of AUTOCONFIG_LEVELS) expect(autoconfigPlan(l).find((p) => p.module === 'antinuke')?.patch.preset).toBe(l);
    expect(autoconfigVerification('light')).toBeNull();
    expect(autoconfigVerification('balanced')?.mode).toBe('button');
    expect(autoconfigVerification('strict')?.mode).toBe('captcha');
    const v = moduleSchemas.get('verification');
    expect(v.safeParse({ ...v.parse({}), ...autoconfigVerification('strict')?.extra }).success).toBe(true);
  });
});

describe('undo snapshot', () => {
  it('merge keeps the FIRST run as "before" and adds up what was created', () => {
    const first = snap({ level: 'light', at: 1, modules: { antinuke: { enabled: false, config: { preset: 'balanced' } } }, logChannelBefore: null, created: { roleIds: ['200000000000000001'], channelIds: ['300000000000000001'], securityRoleIds: [] } });
    const second = snap({ level: 'strict', at: 2, modules: { antinuke: { enabled: true, config: { preset: 'light' } }, automod: { enabled: false, config: {} } }, created: { roleIds: ['200000000000000002'], channelIds: [], securityRoleIds: [] } });
    const m = mergeSnapshots(first, second);
    expect(m.level).toBe('strict');
    expect(m.at).toBe(2);
    expect(m.modules.antinuke?.enabled).toBe(false);
    expect(m.modules.automod).toBeDefined();
    expect(m.logChannelBefore).toBeNull();
    expect(m.created.roleIds).toEqual(['200000000000000001', '200000000000000002']);
    expect(mergeSnapshots(null, second)).toBe(second);
  });

  it('the module config accepts {} and refuses an oversized snapshot', () => {
    expect(AutoconfigConfigSchema.parse({}).last).toBeNull();
    const big = snap({ modules: { x: { enabled: true, config: { blob: 'a'.repeat(160_000) } } } });
    expect(AutoconfigConfigSchema.safeParse({ last: big }).success).toBe(false);
  });
});

describe('config field description', () => {
  it('finds enums, nested settings and ids in the anti-raid schema', () => {
    const cfg = moduleSchemas.get('antiraid').parse({});
    const { fields } = describeConfigFields(moduleSchemas.get('antiraid'), cfg as Record<string, unknown>);
    const by = Object.fromEntries(fields.map((f) => [f.path.join('.'), f]));
    expect(by.preset?.kind).toBe('enum');
    expect(by.preset?.options).toContain('strict');
    expect(by['lockdown.pauseInvites']?.kind).toBe('boolean');
    expect(by['youngAccounts.minAgeHours']?.kind).toBe('number');
    expect(by['youngAccounts.minAgeHours']?.min).toBe(1);
    expect(by.joinCount?.nullable).toBe(true);
  });

  it('recognizes channel and role ids and lists tables as complex', () => {
    const v = describeConfigFields(moduleSchemas.get('verification'), {});
    expect(v.fields.find((f) => f.path[0] === 'channelId')?.kind).toBe('channel');
    expect(v.fields.find((f) => f.path[0] === 'verifiedRoleId')?.kind).toBe('role');
    const t = describeConfigFields(moduleSchemas.get('tickets'), {});
    expect(t.complex).toContain('panels');
    expect(t.fields.find((f) => f.path[0] === 'maxPanelEmbeds')?.max).toBe(10);
  });

  it('describes every registered module without throwing', () => {
    for (const m of MODULES) expect(() => describeConfigFields(moduleSchemas.get(m.id), moduleSchemas.get(m.id).parse({}) as Record<string, unknown>), m.id).not.toThrow();
  });

  it('a nested change sends the whole parent so siblings survive', () => {
    const cfg = moduleSchemas.get('antiraid').parse({}) as Record<string, unknown>;
    const field = describeConfigFields(moduleSchemas.get('antiraid'), cfg).fields.find((f) => f.path.join('.') === 'lockdown.pauseInvites');
    if (!field) throw new Error('field missing');
    const patch = fieldPatch(cfg, field, false) as { lockdown: Record<string, unknown> };
    expect(patch.lockdown.pauseInvites).toBe(false);
    expect(patch.lockdown.cooldownMin).toBe((cfg.lockdown as Record<string, unknown>).cooldownMin);
  });
});

describe('parseFieldInput', () => {
  const fields = describeConfigFields(moduleSchemas.get('antiraid'), {}).fields;
  const num = fields.find((f) => f.path.join('.') === 'youngAccounts.minAgeHours');
  const joinCount = fields.find((f) => f.path[0] === 'joinCount');
  const bool = fields.find((f) => f.path.join('.') === 'lockdown.pauseInvites');
  if (!num || !joinCount || !bool) throw new Error('fields missing');

  it('checks numbers against the schema range', () => {
    expect(parseFieldInput(num, '48')).toEqual({ ok: true, value: 48 });
    expect(parseFieldInput(num, '0')).toEqual({ ok: false, reason: 'range' });
    expect(parseFieldInput(num, '1.5')).toEqual({ ok: false, reason: 'number' });
    expect(parseFieldInput(num, 'abc')).toEqual({ ok: false, reason: 'number' });
  });
  it('empty clears a nullable field and is refused for a required one', () => {
    expect(parseFieldInput(joinCount, '')).toEqual({ ok: true, value: null });
    expect(parseFieldInput(num, '')).toEqual({ ok: false, reason: 'empty' });
  });
  it('reads yes/no and mentions', () => {
    expect(parseFieldInput(bool, 'off')).toEqual({ ok: true, value: false });
    expect(parseFieldInput(bool, 'maybe')).toEqual({ ok: false, reason: 'boolean' });
    const ch = describeConfigFields(moduleSchemas.get('verification'), {}).fields.find((f) => f.path[0] === 'channelId');
    if (!ch) throw new Error('field missing');
    expect(parseFieldInput(ch, '<#123456789012345678>')).toEqual({ ok: true, value: '123456789012345678' });
    expect(parseFieldInput(ch, '12')).toEqual({ ok: false, reason: 'snowflake' });
  });
});
