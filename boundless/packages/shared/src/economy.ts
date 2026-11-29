import { z } from 'zod';
import { neutralizeMassMentions } from './automations';

/** Part 9C: economy and store. Rules, settings and the pure helpers; the money movement lives in `apps/bot/src/economy`. */

export const ECONOMY_LIMITS = {
  /** No account can hold more than this (leaves room for sums inside JavaScript's exact integers). */
  maxBalance: 1_000_000_000_000_000,
  /** The most one command can move. */
  maxAmount: 1_000_000_000_000,
  maxItemPrice: 1_000_000_000,
  itemNameMin: 2,
  itemNameMax: 40,
  itemDescriptionMax: 200,
  itemMessageMax: 1000,
  maxStock: 1_000_000,
  maxHeld: 1000,
  /** Items per buy or gift command. */
  maxQuantity: 100,
  maxShieldHours: 168,
  maxProtectedRoles: 25,
  logPage: 10,
  logKeepDays: 90,
  /** How long the shop list is kept in memory per server. Other clusters see a change after this long at most. */
  itemCacheMs: 10_000,
  dailyGapMs: 24 * 3_600_000,
  /** A daily claim keeps the streak if it comes within this long after the last one. */
  streakWindowMs: 48 * 3_600_000,
} as const;

const snowflake = z.string().regex(/^\d{17,20}$/);
const money = (max: number) => z.number().int().min(0).max(max);

const EarnSchema = z
  .object({
    min: money(1_000_000),
    max: money(1_000_000),
    cooldownSec: z.number().int().min(10).max(604_800),
  })
  .refine((v) => v.min <= v.max, { message: 'min must not be above max' });

export const EconomyConfigSchema = z.object({
  currencyName: z.string().trim().min(1).max(20).default('coins'),
  currencySymbol: z.string().trim().min(1).max(8).default('🪙'),
  daily: z
    .object({
      amount: z.number().int().min(1).max(1_000_000).default(200),
      /** Extra percent per day of streak. */
      streakBonusPct: z.number().int().min(0).max(50).default(5),
      streakMaxDays: z.number().int().min(0).max(365).default(10),
    })
    .default({}),
  work: EarnSchema.default({ min: 50, max: 150, cooldownSec: 3600 }),
  crime: z
    .object({
      min: money(1_000_000).default(100),
      max: money(1_000_000).default(400),
      cooldownSec: z.number().int().min(10).max(604_800).default(7200),
      successChance: z.number().min(0.05).max(0.95).default(0.5),
      /** On failure: this percent of the wallet is lost, at most `fineMax`. */
      finePct: z.number().int().min(0).max(100).default(20),
      fineMax: money(1_000_000).default(500),
    })
    .refine((v) => v.min <= v.max, { message: 'min must not be above max' })
    .default({}),
  transfers: z
    .object({
      enabled: z.boolean().default(true),
      /** Taken from what the sender pays; nobody receives it. */
      feePct: z.number().int().min(0).max(20).default(0),
      maxAmount: z.number().int().min(1).max(ECONOMY_LIMITS.maxAmount).default(1_000_000),
      cooldownSec: z.number().int().min(0).max(3600).default(10),
      /** The sender's Discord account must be at least this old. Stops throw-away accounts from feeding a main account. */
      minAccountAgeDays: z.number().int().min(0).max(365).default(3),
    })
    .default({}),
  rob: z
    .object({
      /** Off until an admin turns it on. */
      enabled: z.boolean().default(false),
      successChance: z.number().min(0.05).max(0.95).default(0.4),
      maxStealPct: z.number().int().min(1).max(100).default(30),
      maxStealAmount: money(ECONOMY_LIMITS.maxAmount).default(10_000),
      /** The victim must hold at least this much in the wallet. The bank can never be robbed. */
      minTargetWallet: z.number().int().min(1).max(ECONOMY_LIMITS.maxAmount).default(100),
      /** The robber must hold at least this much, so a failed attempt can be paid. */
      minRobberWallet: z.number().int().min(0).max(ECONOMY_LIMITS.maxAmount).default(100),
      finePct: z.number().int().min(0).max(100).default(20),
      fineMax: money(ECONOMY_LIMITS.maxAmount).default(5000),
      cooldownSec: z.number().int().min(30).max(604_800).default(3600),
      /** After a successful robbery the victim can not be robbed again for this long. */
      victimGraceMinutes: z.number().int().min(0).max(10_080).default(60),
      /** Members with one of these roles can not be robbed. */
      protectedRoleIds: z.array(snowflake).max(ECONOMY_LIMITS.maxProtectedRoles).default([]),
    })
    .default({}),
});
export type EconomyConfig = z.infer<typeof EconomyConfigSchema>;

export function normalizeEconomyConfig(raw: unknown): EconomyConfig {
  const parsed = EconomyConfigSchema.safeParse(raw ?? {});
  return parsed.success ? parsed.data : EconomyConfigSchema.parse({});
}

/** Overlays the keys of `patch` on `base`, one level into the nested settings (daily, work, crime, transfers, rob). */
export function mergeEconomyConfig(base: EconomyConfig, patch: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(patch)) {
    const cur = (base as Record<string, unknown>)[k];
    out[k] = v && typeof v === 'object' && !Array.isArray(v) && cur && typeof cur === 'object' && !Array.isArray(cur) ? { ...(cur as object), ...(v as object) } : v;
  }
  return out;
}

// ---------- items ----------

export const ITEM_KINDS = ['role', 'message', 'custom', 'shield'] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

export const ItemInputSchema = z
  .object({
    name: z.string().trim().min(ECONOMY_LIMITS.itemNameMin).max(ECONOMY_LIMITS.itemNameMax),
    description: z.string().trim().max(ECONOMY_LIMITS.itemDescriptionMax).default(''),
    price: z.number().int().min(1).max(ECONOMY_LIMITS.maxItemPrice),
    kind: z.enum(ITEM_KINDS),
    roleId: snowflake.nullable().default(null),
    message: z.string().trim().min(1).max(ECONOMY_LIMITS.itemMessageMax).nullable().default(null),
    shieldHours: z.number().int().min(1).max(ECONOMY_LIMITS.maxShieldHours).nullable().default(null),
    /** `null` is unlimited. */
    stock: z.number().int().min(0).max(ECONOMY_LIMITS.maxStock).nullable().default(null),
    /** The most one member can hold at once. `null` is no limit. */
    maxPerMember: z.number().int().min(1).max(ECONOMY_LIMITS.maxHeld).nullable().default(null),
    requiredRoleId: snowflake.nullable().default(null),
    /** Role items only: the role is given when the item is bought. */
    autoUse: z.boolean().default(false),
    enabled: z.boolean().default(true),
  })
  .superRefine((v, ctx) => {
    const need = (ok: boolean, path: string, message: string): void => {
      if (!ok) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [path], message });
    };
    need(v.kind !== 'role' || v.roleId !== null, 'roleId', 'a role item needs a role');
    need(v.kind !== 'message' || v.message !== null, 'message', 'a message item needs a message');
    need(v.kind !== 'shield' || v.shieldHours !== null, 'shieldHours', 'a shield item needs a number of hours');
    need(!v.autoUse || v.kind === 'role', 'autoUse', 'only role items can be used on purchase');
  });
export type ItemInput = z.infer<typeof ItemInputSchema>;

/** Case, accents-compatibility and spacing do not make a different item name. */
export function itemNameKey(name: string): string {
  return name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
}

/** A role item can be held once: more than one would be pointless. Fills that in when the admin did not set a limit. */
export function withItemDefaults(input: ItemInput): ItemInput {
  return input.kind === 'role' && input.maxPerMember === null ? { ...input, maxPerMember: 1 } : input;
}

// ---------- amounts ----------

const SUFFIX: Record<string, number> = { k: 1e3, m: 1e6, b: 1e9 };

/**
 * Reads what a member typed as an amount: `250`, `1,250`, `1.5k`, `2m`, `all`, `half`. Returns `null` for anything else, for zero,
 * and for more than the largest amount one command can move. It does not check that the member has the money.
 */
export function parseAmount(input: string, available: number): number | null {
  const s = input.trim().toLowerCase().replace(/[,_\s]/g, '');
  let n: number;
  if (s === 'all' || s === 'max') n = available;
  else if (s === 'half') n = Math.floor(available / 2);
  else {
    const m = /^(\d+(?:\.\d+)?)([kmb])?$/.exec(s);
    if (!m) return null;
    n = Math.floor(Number(m[1]) * (m[2] ? (SUFFIX[m[2]] as number) : 1));
  }
  if (!Number.isSafeInteger(n) || n < 1 || n > ECONOMY_LIMITS.maxAmount) return null;
  return n;
}

export function formatMoney(amount: number, cfg: Pick<EconomyConfig, 'currencySymbol' | 'currencyName'>): string {
  return `${cfg.currencySymbol} ${amount.toLocaleString('en-US')}`;
}

/** The text a "message" item posts when used. `{user}` pings only that member; `@everyone` and `@here` never ping. */
export function renderItemMessage(template: string, vars: { user: string; server: string; item: string }, maxLength = 2000): string {
  const out = template.replace(/\{(user|server|item)\}/g, (_m, k: 'user' | 'server' | 'item') => vars[k]);
  return neutralizeMassMentions(out).slice(0, maxLength);
}

