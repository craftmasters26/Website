import { createTranslator, type MessageKey, type Translate } from "./i18n";

/**
 * Fair-use limits (Section 4). One object, identical for every server, all free. These protect the
 * infrastructure at 100k-server scale: they are not paywalls and nothing here mentions upgrades.
 * Tune a number here and it changes everywhere (bot, API, dashboard).
 */
export const LIMITS = {
  customCommands: 100,
  automations: 50,
  timedMessages: 25,
  reactionRoleMessages: 100,
  ticketPanels: 10,
  /** Cap on a setting (embeds per panel message), not a count of rows. Discord's own maximum. */
  ticketPanelEmbeds: 10,
  /** Cap on a setting (embeds per introduction message). Discord's own maximum. */
  ticketIntroEmbeds: 10,
  economyStoreItems: 100,
  activeGiveaways: 25,
  activePolls: 25,
  embedTemplates: 50,
  starboards: 5,
  /** Suggestions waiting for a review. */
  openSuggestions: 200,
  tempChannelGenerators: 5,
  basicCounters: 25,
  socialCounters: 25,
  /** Per source type (subreddits, Twitch accounts, ...). */
  socialAlertsPerSource: 50,
  levelRoles: 50,
  customAchievements: 50,
  backupsRetained: 10,
  trustedUsers: 100,
} as const;

export type LimitFeature = keyof typeof LIMITS;

/** Features whose limit is a ceiling for a setting rather than a count of stored things. */
export const CAP_FEATURES: readonly LimitFeature[] = ['ticketPanelEmbeds', 'ticketIntroEmbeds'];

/** Plural noun used in "You reached the maximum of 25 active polls for this server." English default; the localized labels are the `limits.label.*` keys in the i18n catalogs. */
export const LIMIT_LABELS: Record<LimitFeature, string> = {
  customCommands: 'custom commands',
  automations: 'automations',
  timedMessages: 'timed messages',
  reactionRoleMessages: 'reaction role messages',
  ticketPanels: 'ticket panels',
  ticketPanelEmbeds: 'embeds on a ticket panel message',
  ticketIntroEmbeds: 'embeds on a ticket introduction message',
  economyStoreItems: 'store items',
  activeGiveaways: 'active giveaways',
  activePolls: 'active polls',
  embedTemplates: 'embed templates',
  starboards: 'starboards',
  openSuggestions: 'open suggestions',
  tempChannelGenerators: 'temporary-channel generators',
  basicCounters: 'channel stats counters',
  socialCounters: 'social channel stats counters',
  socialAlertsPerSource: 'social alert subscriptions per source type',
  levelRoles: 'level roles',
  customAchievements: 'custom achievements',
  backupsRetained: 'retained backups',
  trustedUsers: 'trusted users',
};

export function getLimit(feature: LimitFeature): number {
  return LIMITS[feature];
}

export function isCapFeature(feature: LimitFeature): boolean {
  return CAP_FEATURES.includes(feature);
}

/** For cap features: forces a configured value into 1..limit. */
export function clampToLimit(feature: LimitFeature, value: number): number {
  return Math.max(1, Math.min(Math.trunc(value), getLimit(feature)));
}

export interface UsageResult {
  feature: LimitFeature;
  limit: number;
  used: number;
  remaining: number;
  /** True when no more can be created. */
  reached: boolean;
}

/** Counts what a server currently has. Each module registers its own, in the part that builds it. */
export type UsageCounter = (guildId: string) => Promise<number>;

export class UsageRegistry {
  private readonly counters = new Map<LimitFeature, UsageCounter>();

  register(feature: LimitFeature, counter: UsageCounter): void {
    if (isCapFeature(feature)) throw new Error(`"${feature}" is a cap on a setting, not a count; use clampToLimit()`);
    if (this.counters.has(feature)) throw new Error(`A usage counter for "${feature}" is already registered`);
    this.counters.set(feature, counter);
  }

  async check(guildId: string, feature: LimitFeature): Promise<UsageResult> {
    const counter = this.counters.get(feature);
    // Failing loudly beats silently allowing unlimited creation when a module forgot to register.
    if (!counter) throw new Error(`No usage counter registered for "${feature}"`);
    const used = Math.max(0, await counter(guildId));
    const limit = getLimit(feature);
    return { feature, limit, used, remaining: Math.max(0, limit - used), reached: used >= limit };
  }
}

export const usage = new UsageRegistry();

/** Current usage against the fair-use limit for one server. */
export function checkUsage(guildId: string, feature: LimitFeature): Promise<UsageResult> {
  return usage.check(guildId, feature);
}

/** Shown when a limit is hit. Deliberately plain: no upgrade wording anywhere. Pass a translator for another language. */
export function limitReachedMessage(feature: LimitFeature, t: Translate = createTranslator("en")): string {
  return t("limits.reached", { limit: getLimit(feature), label: t(`limits.label.${feature}` as MessageKey) });
}

/** The dashboard's usage text, for example `3 / 25`. */
export function formatUsage(result: Pick<UsageResult, 'used' | 'limit'>): string {
  return `${result.used} / ${result.limit}`;
}
