import { describe, expect, it } from 'vitest';
import { AutoModConfigSchema, ModuleSchemaRegistry, normalizeAutoModSettings, normalizeHeatConfig, registerModuleSchemas } from '../src';

describe('AutoMod config schema (needs real zod)', () => {
  it('accepts {} and fills the same defaults the reader uses', () => {
    // The ladder part and the Heat System part are read by two normalizers; together they match the schema.
    expect(AutoModConfigSchema.parse({})).toEqual({ ...normalizeAutoModSettings({}), ...normalizeHeatConfig({}) });
  });

  it('registers for the automod module', () => {
    const registry = new ModuleSchemaRegistry();
    registerModuleSchemas(registry);
    expect(registry.has('automod')).toBe(true);
  });

  it('refuses bad writes', () => {
    const bad = (v: unknown) => AutoModConfigSchema.safeParse(v).success;
    expect(bad({ ladder: [] })).toBe(false);
    expect(bad({ decayMinutes: 0 })).toBe(false);
    expect(bad({ rules: { 'Bad Id': {} } })).toBe(false);
    expect(bad({ rules: { spam: { action: 'explode' } } })).toBe(false);
    expect(bad({ rules: { spam: { unknownKey: 1 } } })).toBe(false);
    expect(bad({ rules: { spam: { params: { text: 'x'.repeat(5000) } } } })).toBe(false);
    expect(bad({ rules: { spam: { enabled: true, action: 'ladder', params: { max: 5 } } } })).toBe(true);
  });
});
