/**
 * Social alert subscription options (Phase 8, part 8D). Pure rules only: what a server can set on one alert (message template,
 * embed or plain, role ping, keyword and kind filters, NSFW handling), how a message is shaped from them, and the request and
 * answer shapes that the `/alerts` command and the workers exchange. The workers apply the options; the bot, the dashboard (15C)
 * and the ChangeRequest processor (10C) use the same checks.
 */
import { globalKey } from './keys';
import { SOCIAL_ITEM_KINDS, type SocialItem, type SocialItemKind, type SocialMessage, type SocialProvider } from './social';

export const SOCIAL_OPTION_LIMITS = { template: 500, keywords: 10, keywordLength: 50, variableLength: 300 } as const;

/** Placeholders a template may use. Anything else is refused when the template is saved. */
export const TEMPLATE_VARIABLES = ['title', 'url', 'author', 'source', 'provider', 'kind', 'text'] as const;
export type TemplateVariable = (typeof TEMPLATE_VARIABLES)[number];

export const NSFW_HANDLING = ['skip', 'text_only', 'allow'] as const;
/** `skip`: the alert is not posted. `text_only`: posted without pictures. `allow`: posted as is (use only in an age-restricted channel). */
export type NsfwHandling = (typeof NSFW_HANDLING)[number];

export const MESSAGE_MODES = ['embed', 'plain'] as const;
export type MessageMode = (typeof MESSAGE_MODES)[number];

/** The `only` choice of the command: which kinds of item to alert. */
export const ONLY_CHOICES = ['all', 'live', 'shorts', 'videos'] as const;
export type OnlyChoice = (typeof ONLY_CHOICES)[number];
const ONLY_KINDS: Record<OnlyChoice, SocialItemKind[]> = { all: [], live: ['live'], shorts: ['short'], videos: ['video'] };

/** Which kinds each provider's adapter can produce. A `kinds` filter that matches none of them would silence the alert for ever, so it is refused. */
export const PROVIDER_ITEM_KINDS: Record<SocialProvider, readonly SocialItemKind[]> = {
  reddit: ['post'],
  twitch: ['live'],
  x: ['post'],
  youtube: ['video', 'short', 'live'],
  rss: ['post'],
  instagram: ['post'],
  tiktok: ['video'],
  bluesky: ['post'],
  kick: ['live'],
  podcast: ['episode'],
};

export interface SocialSubscriptionOptions {
  /** Replaces the first line of the message. Omitted: the provider's own wording. */
  template?: string;
  mode: MessageMode;
  /** One role that is pinged. Never `@everyone`. */
  pingRoleId?: string;
  /** At least one must appear in the title, text or author. Empty: no filter. */
  keywords: string[];
  /** None may appear. */
  excludeKeywords: string[];
  /** Only these kinds are alerted. Empty: all. */
  kinds: SocialItemKind[];
  nsfw: NsfwHandling;
}

export const DEFAULT_SOCIAL_OPTIONS: SocialSubscriptionOptions = { mode: 'embed', keywords: [], excludeKeywords: [], kinds: [], nsfw: 'skip' };

const isSnowflake = (v: unknown): v is string => typeof v === 'string' && /^\d{15,25}$/.test(v);

function cleanKeywords(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const k of raw) {
    if (typeof k !== 'string') continue;
    const v = k.trim().toLowerCase().slice(0, SOCIAL_OPTION_LIMITS.keywordLength);
    if (v && !out.includes(v)) out.push(v);
    if (out.length >= SOCIAL_OPTION_LIMITS.keywords) break;
  }
  return out;
}

/** Reads stored options. Never throws: anything unusable falls back to the default, so an old or hand-edited row cannot stop alerts. */
export function normalizeSubscriptionOptions(raw: unknown): SocialSubscriptionOptions {
  const r = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const template = typeof r.template === 'string' && r.template.trim() && r.template.length <= SOCIAL_OPTION_LIMITS.template && templateIssues(r.template).length === 0 ? r.template : undefined;
  return {
    ...(template !== undefined ? { template } : {}),
    mode: r.mode === 'plain' ? 'plain' : 'embed',
    ...(isSnowflake(r.pingRoleId) ? { pingRoleId: r.pingRoleId } : {}),
    keywords: cleanKeywords(r.keywords),
    excludeKeywords: cleanKeywords(r.excludeKeywords),
    kinds: Array.isArray(r.kinds) ? [...new Set(r.kinds.filter((k): k is SocialItemKind => (SOCIAL_ITEM_KINDS as readonly string[]).includes(k as string)))] : [],
    nsfw: (NSFW_HANDLING as readonly string[]).includes(r.nsfw as string) ? (r.nsfw as NsfwHandling) : 'skip',
  };
}

export type SocialTemplateIssue = 'empty' | 'too_long' | 'unknown_variable';

export function templateIssues(template: string): SocialTemplateIssue[] {
  const text = template.trim();
  if (!text) return ['empty'];
  const issues: SocialTemplateIssue[] = [];
  if (template.length > SOCIAL_OPTION_LIMITS.template) issues.push('too_long');
  if ([...template.matchAll(/\{([^{}]*)\}/g)].some((m) => !(TEMPLATE_VARIABLES as readonly string[]).includes(m[1] ?? ''))) issues.push('unknown_variable');
  return issues;
}

/** `a, b, c` to a clean list (lower case, no duplicates, at most 10 of at most 50 characters). */
export function parseKeywordList(text: string): string[] {
  return cleanKeywords(text.split(/[,\n]/));
}

/** What a person changes. `null` clears a value; leaving a field out keeps it. Keyword lists arrive as comma-separated text. */
export interface SocialOptionsPatch {
  template?: string | null;
  mode?: MessageMode;
  pingRoleId?: string | null;
  keywords?: string | null;
  excludeKeywords?: string | null;
  only?: OnlyChoice;
  nsfw?: NsfwHandling;
}

export type OptionsIssue = 'template_empty' | 'template_too_long' | 'template_unknown_variable' | 'role_invalid' | 'mode_invalid' | 'only_invalid' | 'nsfw_invalid' | 'kinds_unsupported';

export function applyOptionsPatch(current: SocialSubscriptionOptions, patch: SocialOptionsPatch, provider: SocialProvider): { ok: true; options: SocialSubscriptionOptions } | { ok: false; issues: OptionsIssue[] } {
  const issues: OptionsIssue[] = [];
  const next: SocialSubscriptionOptions = { ...current, keywords: [...current.keywords], excludeKeywords: [...current.excludeKeywords], kinds: [...current.kinds] };

  if (patch.template !== undefined) {
    if (patch.template === null) delete next.template;
    else {
      for (const i of templateIssues(patch.template)) issues.push(`template_${i}` as OptionsIssue);
      next.template = patch.template;
    }
  }
  if (patch.mode !== undefined) {
    if ((MESSAGE_MODES as readonly string[]).includes(patch.mode)) next.mode = patch.mode;
    else issues.push('mode_invalid');
  }
  if (patch.pingRoleId !== undefined) {
    if (patch.pingRoleId === null) delete next.pingRoleId;
    else if (isSnowflake(patch.pingRoleId)) next.pingRoleId = patch.pingRoleId;
    else issues.push('role_invalid');
  }
  if (patch.keywords !== undefined) next.keywords = patch.keywords === null ? [] : parseKeywordList(patch.keywords);
  if (patch.excludeKeywords !== undefined) next.excludeKeywords = patch.excludeKeywords === null ? [] : parseKeywordList(patch.excludeKeywords);
  if (patch.only !== undefined) {
    if (!(ONLY_CHOICES as readonly string[]).includes(patch.only)) issues.push('only_invalid');
    else next.kinds = [...ONLY_KINDS[patch.only]];
  }
  if (patch.nsfw !== undefined) {
    if ((NSFW_HANDLING as readonly string[]).includes(patch.nsfw)) next.nsfw = patch.nsfw;
    else issues.push('nsfw_invalid');
  }
  if (next.kinds.length > 0 && !next.kinds.some((k) => PROVIDER_ITEM_KINDS[provider].includes(k))) issues.push('kinds_unsupported');
  return issues.length > 0 ? { ok: false, issues: [...new Set(issues)] } : { ok: true, options: next };
}

/** Should this item be posted for a subscription with these options? Pure and cheap: runs once per item per subscriber. */
export function matchesFilters(item: SocialItem, options: SocialSubscriptionOptions): boolean {
  if (item.nsfw && options.nsfw === 'skip') return false;
  if (options.kinds.length > 0 && !options.kinds.includes(item.kind)) return false;
  if (options.keywords.length === 0 && options.excludeKeywords.length === 0) return true;
  const haystack = `${item.title}\n${item.text ?? ''}\n${item.author ?? ''}`.toLowerCase();
  if (options.keywords.length > 0 && !options.keywords.some((k) => haystack.includes(k))) return false;
  return !options.excludeKeywords.some((k) => haystack.includes(k));
}

const oneLine = (s: string, max: number): string => {
  const t = s.replace(/[\r\n\t\u0000-\u001f\u007f]+/g, ' ').replace(/ {2,}/g, ' ').trim();
  return t.length <= max ? t : `${t.slice(0, Math.max(0, max - 1))}…`;
};

/** Fills a template. Values are cut to one line (`{text}` keeps its line breaks) and unknown placeholders are left as typed. */
export function renderSocialTemplate(template: string, vars: Record<TemplateVariable, string>): string {
  return template.replace(/\{([^{}]*)\}/g, (whole, name: string) => {
    if (!(TEMPLATE_VARIABLES as readonly string[]).includes(name)) return whole;
    const value = vars[name as TemplateVariable] ?? '';
    return name === 'text' ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, SOCIAL_OPTION_LIMITS.variableLength) : oneLine(value, SOCIAL_OPTION_LIMITS.variableLength);
  });
}

/** Applies a subscription's options to the provider's own message. The result still goes through `clampSocialMessage` and never carries a mention but the chosen role. */
export function shapeMessage(message: SocialMessage, item: SocialItem, context: { source: string; providerLabel: string }, options: SocialSubscriptionOptions): SocialMessage {
  let content = message.content;
  if (options.template) {
    const rendered = renderSocialTemplate(options.template, {
      title: item.title,
      url: item.url,
      author: item.author ?? '',
      source: context.source,
      provider: context.providerLabel,
      kind: item.kind,
      text: item.text ?? '',
    });
    if (rendered.trim()) content = rendered;
  }
  let embed = message.embed;
  if (embed && item.nsfw && options.nsfw === 'text_only') {
    const { imageUrl: _image, thumbnailUrl: _thumb, ...rest } = embed;
    embed = rest;
  }
  if (options.mode === 'plain') {
    embed = undefined;
    if (!options.template && item.url && !content.includes(item.url)) content = `${content}\n${item.url}`;
  }
  return { content, ...(embed ? { embed } : {}), ...(options.pingRoleId ? { pingRoleId: options.pingRoleId } : {}) };
}

// ---------------------------------------------------------------- bot <-> workers request/answer

/** Where a worker leaves the answer to request `id` (the bot polls it). One definition for both sides. */
export const socialRpcKey = (id: string): string => globalKey('social', 'rpc', id);

/** The bot has no adapters and no provider keys (those live in the workers), so `/alerts` sends one of these and waits for the answer. */
export type SocialRpcRequest =
  | { op: 'add'; guildId: string; actorId: string; provider: SocialProvider; input: string; channelId: string; options: SocialOptionsPatch }
  | { op: 'remove'; guildId: string; actorId: string; id: string }
  | { op: 'list'; guildId: string; provider?: SocialProvider }
  | { op: 'edit'; guildId: string; actorId: string; id: string; channelId?: string; options: SocialOptionsPatch }
  | { op: 'test'; guildId: string; id: string };

export interface SocialSubscriptionView {
  id: string;
  provider: SocialProvider;
  sourceId: string;
  sourceName: string | null;
  channelId: string;
  enabled: boolean;
  disabledReason: string | null;
  options: SocialSubscriptionOptions;
}

export type SocialRpcFailure = 'no_adapter' | 'invalid' | 'not_found' | 'restricted' | 'unavailable' | 'limit' | 'options_invalid' | 'channel_in_use' | 'bad_request' | 'format_failed' | 'internal';

export type SocialRpcResponse =
  | { ok: true; created?: boolean; subscription?: SocialSubscriptionView; subscriptions?: SocialSubscriptionView[]; limit?: number }
  | { ok: false; reason: SocialRpcFailure; limit?: number; issues?: OptionsIssue[] };

/** Cheap check of a request that came out of Redis. */
export function parseSocialRpcRequest(data: unknown): SocialRpcRequest | null {
  const d = data as Record<string, unknown> | null;
  if (!d || typeof d !== 'object') return null;
  const id = (v: unknown): v is string => typeof v === 'string' && /^\d{15,25}$/.test(v);
  const str = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;
  const provider = (v: unknown): v is SocialProvider => typeof v === 'string' && ['reddit', 'twitch', 'x', 'youtube', 'rss', 'instagram', 'tiktok', 'bluesky', 'kick', 'podcast'].includes(v);
  const patch = (v: unknown): SocialOptionsPatch => (v && typeof v === 'object' && !Array.isArray(v) ? (v as SocialOptionsPatch) : {});
  if (!id(d.guildId)) return null;
  switch (d.op) {
    case 'add':
      return id(d.actorId) && provider(d.provider) && str(d.input, 500) && id(d.channelId) ? { op: 'add', guildId: d.guildId, actorId: d.actorId, provider: d.provider, input: d.input, channelId: d.channelId, options: patch(d.options) } : null;
    case 'remove':
      return id(d.actorId) && str(d.id, 64) ? { op: 'remove', guildId: d.guildId, actorId: d.actorId, id: d.id } : null;
    case 'list':
      return d.provider === undefined || provider(d.provider) ? { op: 'list', guildId: d.guildId, ...(d.provider !== undefined ? { provider: d.provider as SocialProvider } : {}) } : null;
    case 'edit':
      return id(d.actorId) && str(d.id, 64) && (d.channelId === undefined || id(d.channelId)) ? { op: 'edit', guildId: d.guildId, actorId: d.actorId, id: d.id, ...(d.channelId !== undefined ? { channelId: d.channelId as string } : {}), options: patch(d.options) } : null;
    case 'test':
      return str(d.id, 64) ? { op: 'test', guildId: d.guildId, id: d.id } : null;
    default:
      return null;
  }
}
