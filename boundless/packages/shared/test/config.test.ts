import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { MODULES, ModuleSchemaRegistry, buildGuildConfig, defaultGuildConfig } from '../src';

describe('buildGuildConfig', () => {
  it('gives a never-seen server safe defaults for core and every module', () => {
    const cfg = defaultGuildConfig('111111111111111111');
    expect(cfg.core).toEqual({ language: 'en', logChannelId: null });
    expect(Object.keys(cfg.modules).sort()).toEqual(MODULES.map((m) => m.id).sort());
    expect(cfg.modules.antinuke?.enabled).toBe(false);
    expect(cfg.modules.prefix?.enabled).toBe(true); // defaultEnabled platform module
  });

  it('merges stored config and toggles, and reports row versions', () => {
    const schemas = new ModuleSchemaRegistry();
    schemas.register('polls', z.object({ maxOptions: z.number().int().default(5) }));
    const { config, versions } = buildGuildConfig(
      '1',
      {
        configs: [
          { module: 'core', data: { language: 'fr' }, version: 3 },
          { module: 'polls', data: { maxOptions: 8 }, version: 2 },
          { module: 'removed-module', data: {}, version: 1 },
        ],
        states: [{ module: 'polls', enabled: true }],
      },
      schemas,
    );
    expect(config.core.language).toBe('fr');
    expect(config.modules.polls).toEqual({ enabled: true, config: { maxOptions: 8 } });
    expect(config.modules['removed-module']).toBeUndefined();
    expect(versions).toMatchObject({ core: 3, polls: 2 });
  });

  it('replaces invalid stored data with defaults instead of throwing, and says so', () => {
    const { config, problems } = buildGuildConfig('1', { configs: [{ module: 'core', data: { language: 'klingon' }, version: 1 }], states: [] });
    expect(config.core.language).toBe('en');
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/core.*language/);
  });
});

describe('ModuleSchemaRegistry', () => {
  it('rejects unknown modules, duplicates and schemas that need input', () => {
    const r = new ModuleSchemaRegistry();
    expect(() => r.register('nope', z.object({}))).toThrow(/unknown module/);
    r.register('polls', z.object({ a: z.number().default(1) }));
    expect(() => r.register('polls', z.object({}))).toThrow(/already registered/);
    expect(() => r.register('embeds', z.object({ required: z.string() }))).toThrow(/accept \{\}/);
  });
});
