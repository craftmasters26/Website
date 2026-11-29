/**
 * Onboarding message when the bot joins a server (Phase 10 item 4). Pure helpers: which channel to post in and when to post at all.
 * Discord sends GuildCreate for every server on every reconnect, so "is this a real new join" is decided here and tested.
 */
export interface OnboardingChannel {
  id: string;
  name: string;
  /** Discord channel type: 0 text, 5 announcement. Anything else is ignored. */
  type: number;
  position: number;
  /** The bot can view it, send messages and embed links there. */
  canPost: boolean;
}

/** A join counts as new when Discord says the bot joined this recently. Older GuildCreate events are reconnects. */
export const ONBOARDING_FRESH_MS = 5 * 60_000;
/** After posting once, never post again for this long (covers a kick and quick re-invite). */
export const ONBOARDING_REPEAT_TTL_SEC = 30 * 24 * 60 * 60;

export function isFreshJoin(joinedTimestamp: number | null | undefined, now: number): boolean {
  return typeof joinedTimestamp === 'number' && joinedTimestamp > 0 && now - joinedTimestamp >= -60_000 && now - joinedTimestamp <= ONBOARDING_FRESH_MS;
}

const PREFERRED_NAMES = ['general', 'welcome', 'chat', 'lobby', 'bot-commands', 'commands', 'bots'];

/** System channel first, then a well-known name, then the first channel the bot can post in. Null when there is none. */
export function pickOnboardingChannel(channels: readonly OnboardingChannel[], systemChannelId: string | null): string | null {
  const usable = channels.filter((c) => (c.type === 0 || c.type === 5) && c.canPost);
  if (usable.length === 0) return null;
  const system = usable.find((c) => c.id === systemChannelId);
  if (system) return system.id;
  const byName = (name: string): OnboardingChannel | undefined => usable.find((c) => c.name.toLowerCase().includes(name));
  for (const name of PREFERRED_NAMES) {
    const hit = byName(name);
    if (hit) return hit.id;
  }
  return [...usable].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))[0]!.id;
}
