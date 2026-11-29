import { describe, expect, it } from 'vitest';
import { ECONOMY_LIMITS, ItemInputSchema, itemNameKey, mergeEconomyConfig, normalizeEconomyConfig, parseAmount, renderItemMessage } from '../src/economy';

describe('parseAmount', () => {
  it('reads numbers, suffixes and keywords', () => {
    expect(parseAmount('250', 0)).toBe(250);
    expect(parseAmount('1,250', 0)).toBe(1250);
    expect(parseAmount('1.5k', 0)).toBe(1500);
    expect(parseAmount('2M', 0)).toBe(2_000_000);
    expect(parseAmount('all', 99)).toBe(99);
    expect(parseAmount('half', 99)).toBe(49);
  });
  it('refuses zero, negatives, junk and too much', () => {
    expect(parseAmount('0', 5)).toBeNull();
    expect(parseAmount('-5', 5)).toBeNull();
    expect(parseAmount('abc', 5)).toBeNull();
    expect(parseAmount('all', 0)).toBeNull();
    expect(parseAmount(String(ECONOMY_LIMITS.maxAmount + 1), 0)).toBeNull();
  });
});

describe('config', () => {
  it('has safe defaults: robbing off, bank not robbable by design', () => {
    const c = normalizeEconomyConfig(undefined);
    expect(c.rob.enabled).toBe(false);
    expect(c.daily.amount).toBe(200);
  });
  it('merges one level and validates', () => {
    const base = normalizeEconomyConfig({});
    const merged = mergeEconomyConfig(base, { daily: { amount: 500 } });
    expect((merged.daily as { amount: number; streakBonusPct: number }).streakBonusPct).toBe(5);
    expect(normalizeEconomyConfig(merged).daily.amount).toBe(500);
    expect(normalizeEconomyConfig({ work: { min: 10, max: 5, cooldownSec: 60 } }).work.min).toBe(50); // invalid falls back to defaults
  });
});

describe('items', () => {
  const base = { name: 'VIP', price: 100, kind: 'custom' as const };
  it('needs the field its kind uses', () => {
    expect(ItemInputSchema.safeParse({ ...base, kind: 'role' }).success).toBe(false);
    expect(ItemInputSchema.safeParse({ ...base, kind: 'message' }).success).toBe(false);
    expect(ItemInputSchema.safeParse({ ...base, kind: 'shield' }).success).toBe(false);
    expect(ItemInputSchema.safeParse({ ...base, kind: 'role', roleId: '300000000000000001' }).success).toBe(true);
  });
  it('refuses free items and use-on-buy for non-roles', () => {
    expect(ItemInputSchema.safeParse({ ...base, price: 0 }).success).toBe(false);
    expect(ItemInputSchema.safeParse({ ...base, autoUse: true }).success).toBe(false);
  });
  it('name keys ignore case and spacing; messages never ping everyone', () => {
    expect(itemNameKey('  Gold   Coin ')).toBe(itemNameKey('gold coin'));
    expect(renderItemMessage('hi {user} @everyone', { user: '<@1>', server: 's', item: 'i' })).not.toContain('@everyone');
  });
});
