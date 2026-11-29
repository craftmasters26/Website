import { LIMITS, type LimitFeature } from '@boundless/shared';

/**
 * How many of each fair-use item a server has, counted from its config (the bot's API has no usage route).
 * A feature whose list the config does not hold (active polls, active giveaways, retained backups) is simply left out:
 * the page then shows the limit only, never a made-up count. Several key names are tried because modules name their list differently.
 */
const LISTS: ReadonlyArray<readonly [LimitFeature, string, readonly string[]]> = [
  ['customCommands', 'customcommands', ['commands']],
  ['automations', 'automations', ['automations']],
  ['reactionRoleMessages', 'reactionroles', ['panels']],
  ['ticketPanels', 'tickets', ['panels']],
  ['basicCounters', 'statscounters', ['counters']],
  ['socialCounters', 'socialcounters', ['counters']],
  ['tempChannelGenerators', 'tempchannels', ['generators', 'channels']],
  ['timedMessages', 'timedmessages', ['messages', 'items']],
  ['economyStoreItems', 'economy', ['items', 'storeItems', 'store', 'shop']],
  ['customAchievements', 'achievements', ['custom', 'achievements']],
  ['starboards', 'starboard', ['boards', 'starboards']],
  ['levelRoles', 'xp', ['levelRoles']],
  ['embedTemplates', 'embeds', ['templates']],
];

export interface UsageItem { feature: LimitFeature; used: number; max: number }

export function usageFromConfig(config: unknown): { items: UsageItem[] } {
  const modules = (typeof config === 'object' && config !== null ? (config as { modules?: unknown }).modules : undefined) as Record<string, { config?: Record<string, unknown> }> | undefined;
  const items: UsageItem[] = [];
  if (!modules) return { items };
  for (const [feature, module, keys] of LISTS) {
    const cfg = modules[module]?.config;
    if (!cfg) continue;
    const list = keys.map((k) => cfg[k]).find((v) => Array.isArray(v)) as unknown[] | undefined;
    if (list) items.push({ feature, used: list.length, max: LIMITS[feature] });
  }
  return { items };
}
