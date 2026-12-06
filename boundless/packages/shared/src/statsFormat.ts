/**
 * Server statistics (`b?server`, `b?u`, `b?leaderboard`): pure helpers only (number text, the text-command parser, the leaderboard
 * sections), so the bot and later the dashboard agree. The tracking, queries and pictures live in the bot's `serverstats/` folder.
 */

/** Lookback choices of the leaderboard clock button, in days. Data older than `STATS_KEEP_DAYS` is deleted. */
export const STATS_PERIODS_DAYS = [1, 7, 14, 30] as const;
export const STATS_DEFAULT_DAYS = 14;
export const STATS_KEEP_DAYS = 35;

export const STATS_SECTIONS = ['overview', 'message_members', 'voice_members', 'message_channels', 'voice_channels', 'invite_members', 'invites', 'emoji'] as const;
export type StatsSection = (typeof STATS_SECTIONS)[number];
export const STATS_SECTION_LABELS: Readonly<Record<StatsSection, string>> = {
  overview: 'Overview',
  message_members: 'Top Message Members',
  voice_members: 'Top Voice Members',
  message_channels: 'Top Message Channels',
  voice_channels: 'Top Voice Channels',
  invite_members: 'Top Invite Members',
  invites: 'Top Invites',
  emoji: 'Top Emoji',
};

const trimZeros = (s: string): string => (s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s);

/** 769, 4.02k, 7.8k, 12k, 1.2M. */
export function compactNumber(n: number): string {
  const v = Math.max(0, n);
  if (v < 1000) return String(Math.round(v));
  if (v < 1_000_000) return `${trimZeros((v / 1000).toFixed(v < 10_000 ? 2 : v < 100_000 ? 1 : 0))}k`;
  return `${trimZeros((v / 1_000_000).toFixed(v < 10_000_000 ? 2 : 1))}M`;
}

/** 1,262 */
export function groupedNumber(n: number): string {
  return Math.max(0, Math.round(n)).toLocaleString('en-US');
}

/** Seconds as hours: 0, 0.43, 0.85, 12.5. */
export function hoursText(seconds: number): string {
  const h = Math.max(0, seconds) / 3600;
  if (h === 0) return '0';
  return trimZeros(h.toFixed(h < 10 ? 2 : 1));
}

/** The start of the hour a time falls in, in ms. All activity is counted in whole UTC hours. */
export function hourBucket(ms: number): number {
  return Math.floor(ms / 3_600_000) * 3_600_000;
}

/**
 * The stats prefix: the server's text prefix with `?` after it (`b` gives `b?`). A prefix that already ends in a symbol keeps only
 * its letters (`b?` gives `b?`, `bot!` gives `bot?`). Not case sensitive when matched.
 */
export function queryPrefixOf(prefix: string): string {
  const stem = /^\p{L}+[^\p{L}\p{N}\s]$/u.test(prefix) ? prefix.slice(0, -1) : prefix;
  return `${stem}?`;
}

export type StatsCommandKind = 'server' | 'user' | 'leaderboard';
export interface ParsedStatsCommand {
  kind: StatsCommandKind;
  args: string[];
}

const KIND_BY_NAME: Readonly<Record<string, StatsCommandKind>> = {
  server: 'server',
  s: 'server',
  overview: 'server',
  u: 'user',
  user: 'user',
  me: 'user',
  member: 'user',
  profile: 'user',
  leaderboard: 'leaderboard',
  lb: 'leaderboard',
  top: 'leaderboard',
};

/** Reads `b?server`, `B?U @someone`, `b?leaderboard` (any capitalization). Anything else is not ours: null. */
export function parseStatsCommand(content: string, prefix: string): ParsedStatsCommand | null {
  const q = queryPrefixOf(prefix);
  if (content.slice(0, q.length).toLowerCase() !== q.toLowerCase()) return null;
  const [first, ...args] = content.slice(q.length).trim().split(/\s+/);
  const kind = first ? KIND_BY_NAME[first.toLowerCase()] : undefined;
  return kind ? { kind, args } : null;
}
