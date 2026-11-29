import { neutralizeMassMentions } from './automations';

/**
 * Welcome and goodbye messages (Phase 6 item 2). Pure rules only (variables, validation, defaults), so the bot, the dashboard and
 * the ChangeRequest processor agree. No zod here: the stored shape is checked in moduleConfigs.ts with `validateWelcomeMessage`.
 */
export const WELCOME_LIMITS = {
  contentMax: 2000,
  titleMax: 256,
  descriptionMax: 4000,
  imageUrlMax: 512,
  delayMaxSec: 300,
  autoRolesMax: 5,
  /** Messages per server inside one window. Beyond it the extra welcomes are skipped: a raid must not turn the bot into a spammer. */
  burstMax: 10,
  burstWindowMs: 10_000,
} as const;

export const WELCOME_TYPES = ['text', 'embed'] as const;
export type WelcomeType = (typeof WELCOME_TYPES)[number];

export interface WelcomeMessageSettings {
  enabled: boolean;
  /** Nothing is sent until a channel is set. */
  channelId: string | null;
  type: WelcomeType;
  /** Null means the built-in text in the server's language. Variables are filled in when it is sent. */
  content: string | null;
  /** Embed only. */
  title: string | null;
  /** Embed only: 0 to 0xFFFFFF. */
  color: number | null;
  /** Embed only: the member's picture beside the text (the "card"). */
  card: boolean;
  /** Embed only: an https picture under the text. */
  imageUrl: string | null;
}

export interface WelcomeDmSettings {
  enabled: boolean;
  content: string | null;
}

export interface WelcomeSettings {
  welcome: WelcomeMessageSettings;
  goodbye: WelcomeMessageSettings;
  dm: WelcomeDmSettings;
  /** Given to every new human member (bots are never touched). */
  autoRoleIds: string[];
  /** Seconds to wait before the channel message. 0 sends at once. */
  delaySec: number;
}

const message = (): WelcomeMessageSettings => ({ enabled: true, channelId: null, type: 'text', content: null, title: null, color: null, card: false, imageUrl: null });
export const DEFAULT_WELCOME_SETTINGS: WelcomeSettings = {
  welcome: message(),
  goodbye: message(),
  dm: { enabled: false, content: null },
  autoRoleIds: [],
  delaySec: 0,
};

export type WelcomeIssue = 'channel' | 'type' | 'content' | 'title' | 'color' | 'image';
const SNOWFLAKE = /^\d{17,20}$/;
const HTTPS_URL = /^https:\/\/[^\s]+$/i;

export function validateWelcomeMessage(m: WelcomeMessageSettings): WelcomeIssue[] {
  const issues: WelcomeIssue[] = [];
  if (m.channelId !== null && (typeof m.channelId !== 'string' || !SNOWFLAKE.test(m.channelId))) issues.push('channel');
  if (!WELCOME_TYPES.includes(m.type)) issues.push('type');
  const max = m.type === 'embed' ? WELCOME_LIMITS.descriptionMax : WELCOME_LIMITS.contentMax;
  if (m.content !== null && (typeof m.content !== 'string' || m.content.trim().length === 0 || m.content.length > max)) issues.push('content');
  if (m.title !== null && (typeof m.title !== 'string' || m.title.length === 0 || m.title.length > WELCOME_LIMITS.titleMax)) issues.push('title');
  if (m.color !== null && (!Number.isInteger(m.color) || m.color < 0 || m.color > 0xffffff)) issues.push('color');
  if (m.imageUrl !== null && (typeof m.imageUrl !== 'string' || m.imageUrl.length > WELCOME_LIMITS.imageUrlMax || !HTTPS_URL.test(m.imageUrl))) issues.push('image');
  return issues;
}

export interface WelcomeVars {
  userId: string;
  userName: string;
  server: string;
  memberCount: number;
  inviterId: string | null;
  /** Shown instead of a mention when there is no inviter id (for example "the vanity link"). */
  inviterName: string | null;
  invites: number | null;
  /** Shown when the inviter is not known. Comes from i18n. */
  unknown: string;
}

const VARIABLE = /\{([a-z.]{1,20})\}/g;
export const WELCOME_VARIABLES = ['user', 'user.name', 'user.id', 'server', 'membercount', 'inviter', 'inviter.name', 'invites'] as const;

/** Fills in the variables, stops `@everyone` and `@here`, and cuts to `maxLength`. Unknown `{words}` stay as typed. */
export function renderWelcome(template: string, v: WelcomeVars, maxLength: number): string {
  const out = template.replace(VARIABLE, (whole: string, name: string) => {
    switch (name) {
      case 'user':
        return `<@${v.userId}>`;
      case 'user.name':
        return v.userName;
      case 'user.id':
        return v.userId;
      case 'server':
        return v.server;
      case 'membercount':
        return String(v.memberCount);
      case 'inviter':
        return v.inviterId ? `<@${v.inviterId}>` : (v.inviterName ?? v.unknown);
      case 'inviter.name':
        return v.inviterName ?? v.unknown;
      case 'invites':
        return v.invites === null ? '?' : String(v.invites);
      default:
        return whole;
    }
  });
  return neutralizeMassMentions(out).slice(0, maxLength).trimEnd();
}

/** Reads stored welcome settings; anything unreadable falls back to the defaults, field by field. */
export function normalizeWelcomeSettings(raw: unknown): WelcomeSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof WelcomeSettings, unknown>>;
  const msg = (v: unknown): WelcomeMessageSettings => {
    const d = DEFAULT_WELCOME_SETTINGS.welcome;
    if (!v || typeof v !== 'object') return { ...d };
    const m = { ...d, ...(v as Partial<WelcomeMessageSettings>) };
    return validateWelcomeMessage(m).length === 0 && typeof m.enabled === 'boolean' && typeof m.card === 'boolean' ? m : { ...d };
  };
  const dm = r.dm && typeof r.dm === 'object' ? (r.dm as Partial<WelcomeDmSettings>) : {};
  const delay = r.delaySec;
  return {
    welcome: msg(r.welcome),
    goodbye: msg(r.goodbye),
    dm: { enabled: dm.enabled === true, content: typeof dm.content === 'string' && dm.content.trim() && dm.content.length <= WELCOME_LIMITS.contentMax ? dm.content : null },
    autoRoleIds: Array.isArray(r.autoRoleIds) ? r.autoRoleIds.filter((x): x is string => typeof x === 'string' && SNOWFLAKE.test(x)).slice(0, WELCOME_LIMITS.autoRolesMax) : [],
    delaySec: typeof delay === 'number' && Number.isInteger(delay) && delay >= 0 && delay <= WELCOME_LIMITS.delayMaxSec ? delay : 0,
  };
}
