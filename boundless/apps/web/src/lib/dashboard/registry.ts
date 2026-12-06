import { MODULES, isProtectedModule, type LimitFeature } from '@boundless/shared';
import type { Locale } from '../i18n/config';

/**
 * Every dashboard page in one table (Phase 15). Each Section 5 feature appears here exactly once, which a test checks.
 * Titles are [en, fr, es, de]. A page is either a generic module page (toggle + schema-driven settings) or a special one.
 */
export type SectionId = 'protection' | 'management' | 'utilities' | 'social' | 'engagement';
export type PageKind = 'module' | 'social' | 'embeds' | 'leaderboard';
type Titles = readonly [string, string, string, string];

export interface PageDef {
  id: string;
  section: SectionId;
  kind: PageKind;
  /** Module id in the bot (the same as `id` for every page). */
  module: string;
  title: Titles;
  /** Fair-use limits shown as a `3 / 25` row on the page. */
  limits?: readonly LimitFeature[];
  /** Words the dashboard search also matches. */
  keywords?: string;
}

const p = (id: string, section: SectionId, title: Titles, extra: Partial<PageDef> = {}): PageDef => ({ id, section, kind: 'module', module: id, title, ...extra });

export const PAGES: readonly PageDef[] = [
  // Protection
  p('antiraid', 'protection', ['Anti-raid and lockdown', 'Anti-raid et verrouillage', 'Anti-raid y bloqueo', 'Anti-Raid und Sperre'], { keywords: 'raid lockdown joins' }),
  p('antinuke', 'protection', ['Anti-nuke', 'Anti-nuke', 'Anti-nuke', 'Anti-Nuke'], { keywords: 'restore nuke destroy' }),
  p('antispam', 'protection', ['Anti-spam', 'Anti-spam', 'Anti-spam', 'Anti-Spam'], { keywords: 'spam flood' }),
  p('antiwebhook', 'protection', ['Anti-webhook', 'Anti-webhook', 'Anti-webhook', 'Anti-Webhook'], { keywords: 'webhook' }),
  p('botquarantine', 'protection', ['Bot quarantine', 'Quarantaine des bots', 'Cuarentena de bots', 'Bot-Quarantäne'], { keywords: 'bots invite' }),
  p('verification', 'protection', ['Member verification', 'Vérification des membres', 'Verificación de miembros', 'Mitglieder-Verifizierung'], { keywords: 'captcha button' }),
  p('staffguard', 'protection', ['Staff guard', 'Garde du staff', 'Guardia del staff', 'Team-Schutz'], { keywords: 'staff roles' }),
  p('antiimpersonation', 'protection', ['Anti-impersonation', 'Anti-usurpation', 'Anti-suplantación', 'Anti-Imitation'], { keywords: 'impersonate lookalike' }),
  p('backups', 'protection', ['Backups', 'Sauvegardes', 'Copias de seguridad', 'Backups'], { limits: ['backupsRetained'], keywords: 'restore snapshot' }),
  p('automod', 'protection', ['AutoMod', 'AutoMod', 'AutoMod', 'AutoMod'], { keywords: 'links phishing bad words nsfw mentions' }),
  p('logging', 'protection', ['Event logging', "Journal d'événements", 'Registro de eventos', 'Ereignisprotokoll'], { keywords: 'logs categories' }),
  p('network', 'protection', ['Multi-server network', 'Réseau multi-serveurs', 'Red multi-servidor', 'Server-Netzwerk'], { keywords: 'shared bans' }),
  // Server management
  p('automations', 'management', ['Automations', 'Automatisations', 'Automatizaciones', 'Automatisierungen'], { limits: ['automations'] }),
  p('customcommands', 'management', ['Custom commands', 'Commandes personnalisées', 'Comandos personalizados', 'Eigene Befehle'], { limits: ['customCommands'] }),
  p('moderation', 'management', ['Moderation', 'Modération', 'Moderación', 'Moderation'], { keywords: 'ban kick timeout warn' }),
  p('reactionroles', 'management', ['Reaction roles', 'Rôles par réaction', 'Roles por reacción', 'Reaktionsrollen'], { limits: ['reactionRoleMessages'] }),
  p('tickets', 'management', ['Ticketing', 'Tickets', 'Tickets', 'Tickets'], { limits: ['ticketPanels', 'ticketPanelEmbeds', 'ticketIntroEmbeds'], keywords: 'transcripts panel introduction embeds' }),
  p('welcome', 'management', ['Welcome and goodbye', 'Bienvenue et au revoir', 'Bienvenida y despedida', 'Willkommen und Abschied'], { keywords: 'greeting leave' }),
  p('invitetracker', 'management', ['Invite tracker', "Suivi des invitations", 'Seguimiento de invitaciones', 'Einladungs-Tracker'], { keywords: 'invites' }),
  // Utilities
  p('polls', 'utilities', ['Polls', 'Sondages', 'Encuestas', 'Umfragen'], { limits: ['activePolls'] }),
  { id: 'embeds', section: 'utilities', kind: 'embeds', module: 'embeds', title: ['Embed messages', 'Messages embed', 'Mensajes embed', 'Embed-Nachrichten'], limits: ['embedTemplates'], keywords: 'builder preview' },
  p('search', 'utilities', ['Search anything', 'Recherche universelle', 'Buscar cualquier cosa', 'Alles suchen'], { keywords: 'command lookup' }),
  p('statscounters', 'utilities', ['Basic channel stats counters', 'Compteurs de salons de base', 'Contadores básicos de canales', 'Einfache Kanal-Zähler'], { limits: ['basicCounters'] }),
  p('serverstats', 'utilities', ['Server statistics', 'Statistiques du serveur', 'Estadísticas del servidor', 'Server-Statistiken'], { keywords: 'messages voice emoji leaderboard activity charts' }),
  p('socialcounters', 'utilities', ['Social channel stats counters', 'Compteurs sociaux de salons', 'Contadores sociales de canales', 'Soziale Kanal-Zähler'], { limits: ['socialCounters'] }),
  p('tempchannels', 'utilities', ['Temporary channels', 'Salons temporaires', 'Canales temporales', 'Temporäre Kanäle'], { limits: ['tempChannelGenerators'] }),
  p('timedmessages', 'utilities', ['Timed messages', 'Messages programmés', 'Mensajes programados', 'Zeitgesteuerte Nachrichten'], { limits: ['timedMessages'] }),
  // Social alerts (one page, one tab per source)
  { id: 'socialalerts', section: 'social', kind: 'social', module: 'socialalerts', title: ['Social alerts', 'Alertes sociales', 'Alertas sociales', 'Social-Alerts'], limits: ['socialAlertsPerSource'], keywords: 'subreddits twitch x youtube rss instagram tiktok bluesky kick podcasts' },
  // Engagement and fun
  p('birthdays', 'engagement', ['Birthday messages', "Messages d'anniversaire", 'Mensajes de cumpleaños', 'Geburtstagsnachrichten'], {}),
  p('economy', 'engagement', ['Economy and store', 'Économie et boutique', 'Economía y tienda', 'Wirtschaft und Shop'], { limits: ['economyStoreItems'], keywords: 'store items coins' }),
  p('giveaways', 'engagement', ['Giveaways', 'Concours', 'Sorteos', 'Gewinnspiele'], { limits: ['activeGiveaways'] }),
  p('achievements', 'engagement', ['Achievements', 'Succès', 'Logros', 'Erfolge'], { limits: ['customAchievements'] }),
  p('starboard', 'engagement', ['Starboard', 'Starboard', 'Starboard', 'Starboard'], { limits: ['starboards'] }),
  p('xp', 'engagement', ['XP and levels', 'XP et niveaux', 'XP y niveles', 'XP und Level'], { limits: ['levelRoles'], keywords: 'rank level roles' }),
  p('personalizer', 'engagement', ['Bot personalizer', 'Personnalisation du bot', 'Personalizador del bot', 'Bot-Anpassung'], { keywords: 'nickname bio' }),
  p('prefix', 'engagement', ['Custom prefix', 'Préfixe personnalisé', 'Prefijo personalizado', 'Eigenes Präfix'], {}),
  { id: 'leaderboard', section: 'engagement', kind: 'leaderboard', module: 'leaderboard', title: ['Leaderboard and vanity URL', 'Classement et URL personnalisée', 'Clasificación y URL personalizada', 'Rangliste und Vanity-URL'], keywords: 'join button vanity public' },
  p('suggestions', 'engagement', ['Suggestions', 'Suggestions', 'Sugerencias', 'Vorschläge'], {}),
];

/** Pages that are not module settings. They always exist. */
export const EXTRA_PAGES = ['logs', 'sanctions', 'staff', 'settings'] as const;
export type ExtraPage = (typeof EXTRA_PAGES)[number];

export const SECTIONS: readonly { id: SectionId; title: Titles }[] = [
  { id: 'protection', title: ['Protection', 'Protection', 'Protección', 'Schutz'] },
  { id: 'management', title: ['Server management', 'Gestion du serveur', 'Gestión del servidor', 'Serververwaltung'] },
  { id: 'utilities', title: ['Utilities', 'Utilitaires', 'Utilidades', 'Werkzeuge'] },
  { id: 'social', title: ['Social alerts', 'Alertes sociales', 'Alertas sociales', 'Social-Alerts'] },
  { id: 'engagement', title: ['Engagement and fun', 'Engagement et fun', 'Participación y diversión', 'Aktivität und Spaß'] },
];

const LOCALES: readonly Locale[] = ['en', 'fr', 'es', 'de'];
export const pickTitle = (t: Titles, locale: Locale): string => t[LOCALES.indexOf(locale)] ?? t[0];
const byId = new Map(PAGES.map((x) => [x.id, x]));
export const getPage = (id: string): PageDef | undefined => byId.get(id);

/** Does the module this page edits exist in the bot, and is it protected there? */
export function pageIsProtected(page: PageDef): boolean {
  return isProtectedModule(page.module);
}
export const knownModuleIds = (): string[] => MODULES.map((m) => m.id);

export const SOCIAL_SOURCES = [
  { id: 'reddit', title: ['Subreddits', 'Subreddits', 'Subreddits', 'Subreddits'] },
  { id: 'twitch', title: ['Twitch accounts', 'Comptes Twitch', 'Cuentas de Twitch', 'Twitch-Konten'] },
  { id: 'x', title: ['X accounts', 'Comptes X', 'Cuentas de X', 'X-Konten'] },
  { id: 'youtube', title: ['YouTube channels', 'Chaînes YouTube', 'Canales de YouTube', 'YouTube-Kanäle'] },
  { id: 'rss', title: ['RSS feeds', 'Flux RSS', 'Fuentes RSS', 'RSS-Feeds'] },
  { id: 'instagram', title: ['Instagram accounts', 'Comptes Instagram', 'Cuentas de Instagram', 'Instagram-Konten'] },
  { id: 'tiktok', title: ['TikTok accounts', 'Comptes TikTok', 'Cuentas de TikTok', 'TikTok-Konten'] },
  { id: 'bluesky', title: ['Bluesky accounts', 'Comptes Bluesky', 'Cuentas de Bluesky', 'Bluesky-Konten'] },
  { id: 'kick', title: ['Kick accounts', 'Comptes Kick', 'Cuentas de Kick', 'Kick-Konten'] },
  { id: 'podcast', title: ['Podcasts', 'Podcasts', 'Podcasts', 'Podcasts'] },
] as const satisfies readonly { id: string; title: Titles }[];

export interface SearchHit { href: string; label: string; section: string }
/** Dashboard search: matches page titles, ids and keywords, any language. */
export function searchPages(query: string, locale: Locale, base: string): SearchHit[] {
  const q = query.trim().toLowerCase();
  const out: SearchHit[] = [];
  const sectionTitle = (id: SectionId) => pickTitle(SECTIONS.find((s) => s.id === id)?.title ?? ['', '', '', ''], locale);
  for (const page of PAGES) {
    const hay = `${page.id} ${page.keywords ?? ''} ${page.title.join(' ')}`.toLowerCase();
    if (q === '' || hay.includes(q)) out.push({ href: page.id === 'leaderboard' ? `${base}/leaderboard` : `${base}/m/${page.id}`, label: pickTitle(page.title, locale), section: sectionTitle(page.section) });
  }
  return out;
}
