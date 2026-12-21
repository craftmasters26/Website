import type { LucideIcon } from 'lucide-react';
import {
  BadgeCheck, Bot, CalendarClock, Cake, ChartColumn, CircleDot, Clock, Coins, Command, DatabaseBackup, FileText, Gavel, Gift, Hammer, Hash, HandHeart, Layers,
  LayoutDashboard, Lightbulb, Medal, MessageSquareWarning, MousePointerClick, Network, Palette, Rss, ScrollText, Search, Settings, ShieldAlert, ShieldBan, ShieldCheck,
  Siren, Sparkles, Star, Terminal, Ticket, Trophy, UserCheck, UserPlus, Users, UserX, Vote, Webhook, Workflow,
} from 'lucide-react';

/**
 * One Lucide icon per dashboard page, keyed by the page id from `lib/dashboard/registry` (plus the fixed pages). The server builds
 * the navigation from plain data and only passes these keys, so icons never have to cross the server/client boundary.
 */
const ICONS: Record<string, LucideIcon> = {
  overview: LayoutDashboard,
  // Protection
  antiraid: ShieldAlert, antinuke: Siren, antispam: MessageSquareWarning, antiwebhook: Webhook, botquarantine: Bot, verification: BadgeCheck, staffguard: ShieldCheck,
  antiimpersonation: UserX, backups: DatabaseBackup, automod: Gavel, logging: ScrollText, network: Network,
  // Server management
  automations: Workflow, customcommands: Terminal, moderation: Hammer, reactionroles: MousePointerClick, tickets: Ticket, welcome: HandHeart, invitetracker: UserPlus,
  // Utilities
  polls: Vote, embeds: Layers, search: Search, statscounters: Hash, serverstats: ChartColumn, socialcounters: Users, tempchannels: Clock, timedmessages: CalendarClock,
  // Social alerts, engagement and fun
  socialalerts: Rss, birthdays: Cake, economy: Coins, giveaways: Gift, achievements: Medal, starboard: Star, xp: Sparkles, personalizer: Palette, prefix: Command,
  leaderboard: Trophy, suggestions: Lightbulb,
  // Fixed pages
  logs: FileText, sanctions: ShieldBan, staff: UserCheck, settings: Settings,
};

export const iconFor = (key: string | undefined): LucideIcon => (key ? ICONS[key] : undefined) ?? CircleDot;

/** A page's icon at navigation size. Decorative: the label next to it carries the meaning. */
export function ModuleIcon({ id, size = 16, className }: { id: string | undefined; size?: number; className?: string }) {
  const Glyph = iconFor(id);
  return <Glyph size={size} aria-hidden focusable="false" {...(className ? { className } : {})} />;
}
