/**
 * Embed messages (Phase 7 item 2). Pure rules only: the draft a member builds, parsing of the text boxes (colors, links, fields,
 * buttons), validation against Discord's limits, conversion to and from Discord's embed JSON, template names, message links
 * and component ids. The bot, the dashboard (15C) and the ChangeRequest processor (10C) share it. No zod here.
 */
export const EMBED_LIMITS = {
  title: 256,
  /** The embed allows 4096, but a modal text box stops at 4000. */
  description: 4000,
  footer: 2048,
  authorName: 256,
  fieldName: 256,
  fieldValue: 1024,
  fieldsMax: 25,
  /** One row of link buttons. */
  buttonsMax: 5,
  buttonLabel: 80,
  /** Discord's cap on all text of one embed together. */
  total: 6000,
  urlMax: 512,
  templateName: 32,
  /** How long an unfinished builder stays open. */
  draftTtlMs: 15 * 60_000,
} as const;

export const DEFAULT_EMBED_COLOR = '#5B8CFF';

export interface EmbedField { name: string; value: string; inline: boolean }
export interface EmbedButton { label: string; url: string }

/** What the builder holds. Empty text means "not set" (that is what a modal box returns when left blank). */
export interface EmbedDraft {
  title: string;
  description: string;
  color: number | null;
  footer: string;
  imageUrl: string;
  thumbnailUrl: string;
  authorName: string;
  fields: EmbedField[];
  buttons: EmbedButton[];
}

export function emptyDraft(): EmbedDraft {
  return { title: '', description: '', color: null, footer: '', imageUrl: '', thumbnailUrl: '', authorName: '', fields: [], buttons: [] };
}

/** Discord embed JSON, only the parts the builder uses. */
export interface EmbedJson {
  title?: string;
  description?: string;
  color?: number;
  footer?: { text: string };
  image?: { url: string };
  thumbnail?: { url: string };
  author?: { name: string };
  fields?: Array<{ name: string; value: string; inline?: boolean }>;
}
export interface LinkButtonJson { type: 2; style: 5; label: string; url: string }
export interface ButtonRowJson { type: 1; components: LinkButtonJson[] }

export type EmbedIssue =
  | 'empty' | 'title_long' | 'description_long' | 'footer_long' | 'author_long' | 'total_long'
  | 'color_invalid' | 'image_url' | 'thumbnail_url'
  | 'field_format' | 'field_name_long' | 'field_value_long' | 'fields_count'
  | 'button_format' | 'button_url' | 'button_label_long' | 'buttons_count';

const NAMED_COLORS: Record<string, number> = { red: 0xed4245, green: 0x57f287, blue: 0x5865f2, yellow: 0xfee75c, orange: 0xe67e22, purple: 0x9b59b6, pink: 0xeb459e, white: 0xffffff, black: 0x000000, grey: 0x95a5a6, gray: 0x95a5a6 };

/** Accepts `#5B8CFF`, `5B8CFF`, `0x5B8CFF`, `#fff` or a basic color name. Blank means "no color". */
export function parseColor(text: string): { ok: true; value: number | null } | { ok: false } {
  const raw = text.trim().toLowerCase();
  if (!raw) return { ok: true, value: null };
  if (raw in NAMED_COLORS) return { ok: true, value: NAMED_COLORS[raw]! };
  const hex = raw.replace(/^#|^0x/, '');
  if (/^[0-9a-f]{3}$/.test(hex)) return { ok: true, value: parseInt(hex.split('').map((c) => c + c).join(''), 16) };
  if (/^[0-9a-f]{6}$/.test(hex)) return { ok: true, value: parseInt(hex, 16) };
  return { ok: false };
}

export function colorToHex(color: number | null): string {
  return color === null ? '' : `#${color.toString(16).padStart(6, '0').toUpperCase()}`;
}

/** An http(s) link without a password in it, or null. Blank input gives ''. Used for images and buttons. */
export function safeLink(text: string): string | null {
  const raw = text.trim();
  if (!raw) return '';
  if (raw.length > EMBED_LIMITS.urlMax) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/** One field per line: `Name | Value` or `Name | Value | inline`. */
export function parseFieldsText(text: string): { fields: EmbedField[]; issues: EmbedIssue[] } {
  const fields: EmbedField[] = [];
  const issues = new Set<EmbedIssue>();
  for (const line of text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
    const parts = line.split('|').map((p) => p.trim());
    const last = parts[parts.length - 1]?.toLowerCase();
    const inline = parts.length >= 3 && (last === 'inline' || last === 'true' || last === 'yes');
    const body = parts.length >= 3 && (inline || last === 'block' || last === 'false' || last === 'no') ? parts.slice(0, -1) : parts;
    const name = body[0] ?? '';
    const value = body.slice(1).join(' | ');
    if (!name || !value) { issues.add('field_format'); continue; }
    if (name.length > EMBED_LIMITS.fieldName) { issues.add('field_name_long'); continue; }
    if (value.length > EMBED_LIMITS.fieldValue) { issues.add('field_value_long'); continue; }
    fields.push({ name, value, inline });
  }
  if (fields.length > EMBED_LIMITS.fieldsMax) { issues.add('fields_count'); fields.length = EMBED_LIMITS.fieldsMax; }
  return { fields, issues: [...issues] };
}

export function fieldsToText(fields: readonly EmbedField[]): string {
  return fields.map((f) => `${f.name} | ${f.value}${f.inline ? ' | inline' : ''}`).join('\n');
}

/** One link button per line: `Label | https://example.com`. Only link buttons exist: they need no stored state. */
export function parseButtonsText(text: string): { buttons: EmbedButton[]; issues: EmbedIssue[] } {
  const buttons: EmbedButton[] = [];
  const issues = new Set<EmbedIssue>();
  for (const line of text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
    const cut = line.indexOf('|');
    const label = cut < 0 ? '' : line.slice(0, cut).trim();
    const link = cut < 0 ? '' : line.slice(cut + 1).trim();
    if (!label || !link) { issues.add('button_format'); continue; }
    if (label.length > EMBED_LIMITS.buttonLabel) { issues.add('button_label_long'); continue; }
    const url = safeLink(link);
    if (!url) { issues.add('button_url'); continue; }
    buttons.push({ label, url });
  }
  if (buttons.length > EMBED_LIMITS.buttonsMax) { issues.add('buttons_count'); buttons.length = EMBED_LIMITS.buttonsMax; }
  return { buttons, issues: [...issues] };
}

export function buttonsToText(buttons: readonly EmbedButton[]): string {
  return buttons.map((b) => `${b.label} | ${b.url}`).join('\n');
}

/** Characters Discord counts toward the 6000 total. */
export function draftLength(d: EmbedDraft): number {
  return d.title.length + d.description.length + d.footer.length + d.authorName.length + d.fields.reduce((n, f) => n + f.name.length + f.value.length, 0);
}

export function draftHasContent(d: EmbedDraft): boolean {
  return !!(d.title || d.description || d.footer || d.imageUrl || d.thumbnailUrl || d.authorName || d.fields.length);
}

/** Everything that stops the draft from being posted. An empty list means it is fine. */
export function validateDraft(d: EmbedDraft): EmbedIssue[] {
  const out: EmbedIssue[] = [];
  if (!draftHasContent(d)) out.push('empty');
  if (d.title.length > EMBED_LIMITS.title) out.push('title_long');
  if (d.description.length > EMBED_LIMITS.description) out.push('description_long');
  if (d.footer.length > EMBED_LIMITS.footer) out.push('footer_long');
  if (d.authorName.length > EMBED_LIMITS.authorName) out.push('author_long');
  if (d.imageUrl && safeLink(d.imageUrl) === null) out.push('image_url');
  if (d.thumbnailUrl && safeLink(d.thumbnailUrl) === null) out.push('thumbnail_url');
  if (d.fields.length > EMBED_LIMITS.fieldsMax) out.push('fields_count');
  if (d.fields.some((f) => !f.name || !f.value)) out.push('field_format');
  if (d.fields.some((f) => f.name.length > EMBED_LIMITS.fieldName)) out.push('field_name_long');
  if (d.fields.some((f) => f.value.length > EMBED_LIMITS.fieldValue)) out.push('field_value_long');
  if (d.buttons.length > EMBED_LIMITS.buttonsMax) out.push('buttons_count');
  if (d.buttons.some((b) => !b.label || safeLink(b.url) === null || safeLink(b.url) === '')) out.push('button_url');
  if (d.buttons.some((b) => b.label.length > EMBED_LIMITS.buttonLabel)) out.push('button_label_long');
  if (draftLength(d) > EMBED_LIMITS.total) out.push('total_long');
  return out;
}

export function draftToEmbed(d: EmbedDraft, fallbackColor?: number): EmbedJson {
  const e: EmbedJson = {};
  if (d.title) e.title = d.title;
  if (d.description) e.description = d.description;
  const color = d.color ?? fallbackColor;
  if (color !== undefined) e.color = color;
  if (d.footer) e.footer = { text: d.footer };
  if (d.imageUrl) e.image = { url: d.imageUrl };
  if (d.thumbnailUrl) e.thumbnail = { url: d.thumbnailUrl };
  if (d.authorName) e.author = { name: d.authorName };
  if (d.fields.length) e.fields = d.fields.map((f) => ({ name: f.name, value: f.value, inline: f.inline }));
  return e;
}

/** The button row of a draft, or an empty list. */
export function draftToRows(d: EmbedDraft): ButtonRowJson[] {
  if (!d.buttons.length) return [];
  return [{ type: 1, components: d.buttons.map((b) => ({ type: 2 as const, style: 5 as const, label: b.label, url: b.url })) }];
}

/** Reads an embed (and the link buttons under it) back into a draft, so an existing message can be edited. */
export function draftFromMessage(embed: EmbedJson | undefined, rows: ReadonlyArray<{ components?: ReadonlyArray<{ type?: number; style?: number; label?: string; url?: string }> }> = []): EmbedDraft {
  const d = emptyDraft();
  if (embed) {
    d.title = embed.title ?? '';
    d.description = embed.description ?? '';
    d.color = typeof embed.color === 'number' ? embed.color : null;
    d.footer = embed.footer?.text ?? '';
    d.imageUrl = embed.image?.url ?? '';
    d.thumbnailUrl = embed.thumbnail?.url ?? '';
    d.authorName = embed.author?.name ?? '';
    d.fields = (embed.fields ?? []).map((f) => ({ name: f.name, value: f.value, inline: !!f.inline }));
  }
  for (const row of rows) for (const c of row.components ?? []) if (c.style === 5 && c.url && c.label && d.buttons.length < EMBED_LIMITS.buttonsMax) d.buttons.push({ label: c.label, url: c.url });
  return d;
}

/** Reads a stored template back safely: wrong types become empty values, lists are cut to the limits. */
export function parseStoredDraft(raw: unknown): EmbedDraft {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '');
  const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
  const d = emptyDraft();
  d.title = str(r.title, EMBED_LIMITS.title);
  d.description = str(r.description, EMBED_LIMITS.description);
  d.color = typeof r.color === 'number' && Number.isInteger(r.color) && r.color >= 0 && r.color <= 0xffffff ? r.color : null;
  d.footer = str(r.footer, EMBED_LIMITS.footer);
  d.imageUrl = str(r.imageUrl, EMBED_LIMITS.urlMax);
  d.thumbnailUrl = str(r.thumbnailUrl, EMBED_LIMITS.urlMax);
  d.authorName = str(r.authorName, EMBED_LIMITS.authorName);
  for (const f of list(r.fields).slice(0, EMBED_LIMITS.fieldsMax)) {
    const x = (f ?? {}) as Record<string, unknown>;
    const name = str(x.name, EMBED_LIMITS.fieldName);
    const value = str(x.value, EMBED_LIMITS.fieldValue);
    if (name && value) d.fields.push({ name, value, inline: x.inline === true });
  }
  for (const b of list(r.buttons).slice(0, EMBED_LIMITS.buttonsMax)) {
    const x = (b ?? {}) as Record<string, unknown>;
    const label = str(x.label, EMBED_LIMITS.buttonLabel);
    const url = safeLink(str(x.url, EMBED_LIMITS.urlMax));
    if (label && url) d.buttons.push({ label, url });
  }
  return d;
}

// ---- templates ----

const TEMPLATE_NAME = /^[a-z0-9][a-z0-9-]{0,31}$/;
export function normalizeTemplateName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, '-');
}
export function isTemplateName(name: string): boolean {
  return TEMPLATE_NAME.test(name);
}

// ---- component ids and message links ----

/** `em:b:<session>:<action>` for buttons and `em:m:<session>:<form>` for modals. The session id is 10 lowercase letters or digits. */
export const EMBED_ACTIONS = ['basic', 'more', 'post', 'save', 'cancel'] as const;
export const EMBED_FORMS = ['basic', 'more', 'save'] as const;
export type EmbedAction = (typeof EMBED_ACTIONS)[number];
export type EmbedForm = (typeof EMBED_FORMS)[number];

export function embedButtonId(sid: string, action: EmbedAction): string {
  return `em:b:${sid}:${action}`;
}
export function embedModalId(sid: string, form: EmbedForm): string {
  return `em:m:${sid}:${form}`;
}
export function parseEmbedComponentId(id: string): { kind: 'button'; sid: string; action: EmbedAction } | { kind: 'modal'; sid: string; form: EmbedForm } | null {
  const m = /^em:(b|m):([a-z0-9]{10}):([a-z]{3,8})$/.exec(id);
  if (!m) return null;
  if (m[1] === 'b') return (EMBED_ACTIONS as readonly string[]).includes(m[3]!) ? { kind: 'button', sid: m[2]!, action: m[3] as EmbedAction } : null;
  return (EMBED_FORMS as readonly string[]).includes(m[3]!) ? { kind: 'modal', sid: m[2]!, form: m[3] as EmbedForm } : null;
}

/** `https://discord.com/channels/<guild>/<channel>/<message>` (also ptb, canary and discordapp.com). */
export function parseMessageLink(text: string): { guildId: string; channelId: string; messageId: string } | null {
  const m = /^https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/channels\/(\d{17,20})\/(\d{17,20})\/(\d{17,20})\/?$/.exec(text.trim());
  return m ? { guildId: m[1]!, channelId: m[2]!, messageId: m[3]! } : null;
}

// ---- module settings ----

export interface EmbedsSettings {
  /** Used when an embed has no color of its own. */
  defaultColor: string;
}
export function embedsSettingsOf(raw: unknown): EmbedsSettings {
  const c = (raw as { defaultColor?: unknown } | null | undefined)?.defaultColor;
  const parsed = typeof c === 'string' ? parseColor(c) : { ok: false as const };
  return { defaultColor: parsed.ok && parsed.value !== null ? colorToHex(parsed.value) : DEFAULT_EMBED_COLOR };
}
