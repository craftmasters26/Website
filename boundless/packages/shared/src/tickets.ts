/**
 * Tickets (Phase 6 item 4, core part): a panel message with buttons or a select menu opens a private ticket channel.
 * Pure rules only (validation, naming, component ids, priorities), so the bot, the dashboard and the ChangeRequest processor agree.
 * No zod here: the stored shape is checked in moduleConfigs.ts.
 */
import { LIMITS } from './limits';

export const TICKET_LIMITS = {
  /** Discord allows 25 buttons (5 rows of 5) or 25 select options. */
  categoriesPerPanel: 25,
  staffRolesMax: 10,
  labelMax: 80,
  descriptionMax: 100,
  embedTitleMax: 256,
  embedDescriptionMax: 3000,
  contentMax: 2000,
  noteMax: 1000,
  notesShown: 10,
  /** Notes kept per ticket (stops one ticket from growing without end). */
  notesMax: 100,
  reasonMax: 300,
  nameTemplateMax: 80,
  channelNameMax: 100,
  /** One member may open this many tickets per window (spam protection; the per-user open-ticket limit comes in 6D). */
  openMax: 3,
  openWindowMs: 60_000,
  /** Part 6D: open tickets one member may have at once (the server picks 1 to this; default below). */
  openPerUserMax: 20,
  openPerUserDefault: 3,
  /** Part 6D: close a ticket after this many hours without a message (0 = off). 30 days at most. */
  inactivityHoursMax: 720,
  /** Part 6D: a transcript keeps the newest messages up to this count, and stops at this many characters per file (a cut is marked in the file). */
  transcriptMaxMessages: 2000,
  transcriptMaxChars: 1_000_000,
  /** Part 6D: stored transcripts older than this are deleted by the hourly clean-up. */
  transcriptKeepDays: 365,
} as const;

export const TICKET_STYLES = ['button', 'select'] as const;
export type TicketStyle = (typeof TICKET_STYLES)[number];
export const TICKET_PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const;
export type TicketPriority = (typeof TICKET_PRIORITIES)[number];
export const TICKET_STATUSES = ['open', 'closed', 'deleted'] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export const DEFAULT_NAME_TEMPLATE = '{category}-{number}';

export interface TicketEmbed {
  title: string | null;
  description: string | null;
  color: number | null;
}

export interface TicketIntro {
  /** Text above the embeds. `{user}`, `{category}`, `{number}`, `{server}`. */
  content: string | null;
  embeds: TicketEmbed[];
}

export interface TicketCategory {
  /** Six lowercase letters or digits. Part of every button's id. */
  id: string;
  label: string;
  emoji: string | null;
  /** Shown under the option in a select menu. */
  description: string | null;
  /** Extra staff roles for this category, on top of the server-wide ones. */
  staffRoleIds: string[];
  /** The Discord category (channel group) tickets of this kind are created in. */
  parentId: string | null;
  nameTemplate: string;
  intro: TicketIntro;
}

export interface TicketPanel {
  id: string;
  enabled: boolean;
  style: TicketStyle;
  channelId: string;
  messageId: string | null;
  embeds: TicketEmbed[];
  categories: TicketCategory[];
  createdBy: string | null;
  createdAt: number;
}

export interface TicketSettings {
  /** Most embeds on a panel message. Up to Discord's limit (`LIMITS.ticketPanelEmbeds`). */
  maxPanelEmbeds: number;
  /** Most embeds on a ticket introduction message. Up to `LIMITS.ticketIntroEmbeds`. */
  maxIntroEmbeds: number;
  staffRoleIds: string[];
  logChannelId: string | null;
  /** The member who opened a ticket may close it. */
  ownerCanClose: boolean;
  /** Part 6D: save a transcript when a ticket is closed or deleted (HTML and text, to the log channel, and stored). */
  transcripts: boolean;
  /** Part 6D: also send the transcript to the member who opened the ticket (direct message; ignored when their DMs are closed). */
  transcriptDm: boolean;
  /** Part 6D: when a ticket channel is deleted, keep its transcript available. Off: the stored copy is deleted with the channel. */
  keepDeletedTranscripts: boolean;
  /** Part 6D: close an open ticket after this many hours without a message. 0 = never. */
  inactivityHours: number;
  /** Part 6D: open tickets one member may have at once. */
  maxOpenPerUser: number;
}

export const DEFAULT_TICKET_SETTINGS: TicketSettings = {
  maxPanelEmbeds: 1,
  maxIntroEmbeds: 1,
  staffRoleIds: [],
  logChannelId: null,
  ownerCanClose: true,
  transcripts: true,
  transcriptDm: true,
  keepDeletedTranscripts: true,
  inactivityHours: 0,
  maxOpenPerUser: TICKET_LIMITS.openPerUserDefault,
};

export type TicketIssue =
  | 'id' | 'style' | 'channel' | 'message' | 'embeds' | 'embeds_cap' | 'embed' | 'categories' | 'category_duplicate'
  | 'category_id' | 'label' | 'emoji' | 'description' | 'staff' | 'parent' | 'template' | 'intro' | 'intro_cap' | 'content';

const SNOWFLAKE = /^\d{17,20}$/;
export const TICKET_ID_PATTERN = /^[a-z0-9]{6}$/;
const ID_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

export function newTicketId(random: () => number = Math.random): string {
  let out = '';
  for (let i = 0; i < 6; i++) out += ID_ALPHABET[Math.floor(random() * ID_ALPHABET.length)];
  return out;
}

/** The highest embed counts a server may set. The Discord maximum, shared with Section 4. */
export const embedCapMax = (kind: 'panel' | 'intro'): number => (kind === 'panel' ? LIMITS.ticketPanelEmbeds : LIMITS.ticketIntroEmbeds);

// ---------- validation ----------

export function validateEmbed(e: TicketEmbed): boolean {
  if (!e || typeof e !== 'object') return false;
  if (e.title !== null && (typeof e.title !== 'string' || e.title.length === 0 || e.title.length > TICKET_LIMITS.embedTitleMax)) return false;
  if (e.description !== null && (typeof e.description !== 'string' || e.description.length === 0 || e.description.length > TICKET_LIMITS.embedDescriptionMax)) return false;
  if (e.color !== null && (!Number.isInteger(e.color) || e.color < 0 || e.color > 0xffffff)) return false;
  return e.title !== null || e.description !== null; // an empty embed is refused by Discord
}

export function validateCategory(c: TicketCategory, introCap: number): TicketIssue[] {
  const issues: TicketIssue[] = [];
  if (typeof c.id !== 'string' || !TICKET_ID_PATTERN.test(c.id)) issues.push('category_id');
  if (typeof c.label !== 'string' || c.label.length === 0 || c.label.length > TICKET_LIMITS.labelMax) issues.push('label');
  if (c.emoji !== null && (typeof c.emoji !== 'string' || c.emoji.length === 0 || c.emoji.length > 64)) issues.push('emoji');
  if (c.description !== null && (typeof c.description !== 'string' || c.description.length === 0 || c.description.length > TICKET_LIMITS.descriptionMax)) issues.push('description');
  if (!Array.isArray(c.staffRoleIds) || c.staffRoleIds.length > TICKET_LIMITS.staffRolesMax || c.staffRoleIds.some((r) => !SNOWFLAKE.test(r))) issues.push('staff');
  if (c.parentId !== null && (typeof c.parentId !== 'string' || !SNOWFLAKE.test(c.parentId))) issues.push('parent');
  if (typeof c.nameTemplate !== 'string' || c.nameTemplate.length === 0 || c.nameTemplate.length > TICKET_LIMITS.nameTemplateMax) issues.push('template');
  const intro = c.intro;
  if (!intro || !Array.isArray(intro.embeds) || intro.embeds.some((e) => !validateEmbed(e))) issues.push('intro');
  else if (intro.embeds.length > introCap) issues.push('intro_cap');
  if (intro && intro.content !== null && (typeof intro.content !== 'string' || intro.content.length === 0 || intro.content.length > TICKET_LIMITS.contentMax)) issues.push('content');
  return issues;
}

/** `caps` are the server's current embed settings. Lowering a cap below what a panel already uses is refused. */
export function validateTicketPanel(p: TicketPanel, caps: Pick<TicketSettings, 'maxPanelEmbeds' | 'maxIntroEmbeds'>): TicketIssue[] {
  const issues = new Set<TicketIssue>();
  if (typeof p.id !== 'string' || !TICKET_ID_PATTERN.test(p.id)) issues.add('id');
  if (!TICKET_STYLES.includes(p.style)) issues.add('style');
  if (typeof p.channelId !== 'string' || !SNOWFLAKE.test(p.channelId)) issues.add('channel');
  if (p.messageId !== null && (typeof p.messageId !== 'string' || !SNOWFLAKE.test(p.messageId))) issues.add('message');
  if (!Array.isArray(p.embeds) || p.embeds.some((e) => !validateEmbed(e))) issues.add('embed');
  else if (p.embeds.length > Math.min(caps.maxPanelEmbeds, LIMITS.ticketPanelEmbeds)) issues.add('embeds_cap');
  if (!Array.isArray(p.categories) || p.categories.length > TICKET_LIMITS.categoriesPerPanel) issues.add('categories');
  else {
    if (new Set(p.categories.map((c) => c.id)).size !== p.categories.length) issues.add('category_duplicate');
    for (const c of p.categories) for (const i of validateCategory(c, Math.min(caps.maxIntroEmbeds, LIMITS.ticketIntroEmbeds))) issues.add(i);
  }
  return [...issues];
}

export type TicketPublishIssue = 'no_categories' | 'no_content';
/** What is still missing before the panel message can be posted. */
export function ticketPublishIssues(p: Pick<TicketPanel, 'categories' | 'embeds'>): TicketPublishIssue[] {
  if (p.categories.length === 0) return ['no_categories'];
  if (p.embeds.length === 0) return ['no_content'];
  return [];
}

export function rawTicketPanels(raw: unknown): unknown[] {
  const list = (raw as { panels?: unknown } | null | undefined)?.panels;
  return Array.isArray(list) ? list : [];
}

export function ticketSettingsOf(raw: unknown): TicketSettings {
  const r = (raw ?? {}) as Partial<TicketSettings>;
  const d = DEFAULT_TICKET_SETTINGS;
  const cap = (v: unknown, max: number, dflt: number): number => (Number.isInteger(v) && (v as number) >= 1 && (v as number) <= max ? (v as number) : dflt);
  return {
    maxPanelEmbeds: cap(r.maxPanelEmbeds, LIMITS.ticketPanelEmbeds, d.maxPanelEmbeds),
    maxIntroEmbeds: cap(r.maxIntroEmbeds, LIMITS.ticketIntroEmbeds, d.maxIntroEmbeds),
    staffRoleIds: Array.isArray(r.staffRoleIds) ? r.staffRoleIds.filter((x) => typeof x === 'string' && SNOWFLAKE.test(x)) : [],
    logChannelId: typeof r.logChannelId === 'string' && SNOWFLAKE.test(r.logChannelId) ? r.logChannelId : null,
    ownerCanClose: r.ownerCanClose !== false,
    transcripts: r.transcripts !== false,
    transcriptDm: r.transcriptDm !== false,
    keepDeletedTranscripts: r.keepDeletedTranscripts !== false,
    inactivityHours: Number.isInteger(r.inactivityHours) && (r.inactivityHours as number) >= 0 && (r.inactivityHours as number) <= TICKET_LIMITS.inactivityHoursMax ? (r.inactivityHours as number) : d.inactivityHours,
    maxOpenPerUser: cap(r.maxOpenPerUser, TICKET_LIMITS.openPerUserMax, d.maxOpenPerUser),
  };
}

/** Valid panels only. Rows that cannot be read are ignored here (and left alone in storage); duplicate ids keep the first. */
export function normalizeTicketPanels(raw: unknown): TicketPanel[] {
  const caps = ticketSettingsOf(raw);
  const seen = new Set<string>();
  const out: TicketPanel[] = [];
  for (const row of rawTicketPanels(raw)) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Partial<TicketPanel>;
    const embed = (e: Partial<TicketEmbed> | null | undefined): TicketEmbed => ({ title: e?.title ?? null, description: e?.description ?? null, color: e?.color ?? null });
    const p: TicketPanel = {
      id: typeof r.id === 'string' ? r.id : '',
      enabled: r.enabled !== false,
      style: (r.style ?? 'button') as TicketStyle,
      channelId: typeof r.channelId === 'string' ? r.channelId : '',
      messageId: r.messageId ?? null,
      embeds: Array.isArray(r.embeds) ? r.embeds.map(embed) : [],
      categories: Array.isArray(r.categories)
        ? r.categories.map((c) => ({
            id: c?.id as string,
            label: c?.label as string,
            emoji: c?.emoji ?? null,
            description: c?.description ?? null,
            staffRoleIds: c?.staffRoleIds ?? [],
            parentId: c?.parentId ?? null,
            nameTemplate: c?.nameTemplate ?? DEFAULT_NAME_TEMPLATE,
            intro: { content: c?.intro?.content ?? null, embeds: Array.isArray(c?.intro?.embeds) ? c!.intro!.embeds.map(embed) : [] },
          }))
        : [],
      createdBy: r.createdBy ?? null,
      createdAt: r.createdAt ?? 0,
    };
    if (validateTicketPanel(p, caps).length > 0 || seen.has(p.id)) continue;
    seen.add(p.id);
    out.push(p);
  }
  return out;
}

// ---------- names ----------

/** Lowercase letters, digits, `-` and `_`. Anything else becomes `-`; runs and edges are trimmed. */
export function slugify(text: string, max: number = TICKET_LIMITS.channelNameMax): string {
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/g, '');
}

/** `{category}`, `{number}` (4 digits), `{user}` (the member's name). Never empty: falls back to `ticket-0001`. */
export function renderTicketName(template: string, vars: { category: string; number: number; user: string }): string {
  const text = template.replace(/\{(category|number|user)\}/g, (_m, k: string) => (k === 'number' ? String(vars.number).padStart(4, '0') : slugify(k === 'user' ? vars.user : vars.category)));
  return slugify(text) || `ticket-${String(vars.number).padStart(4, '0')}`;
}

/** `{user}`, `{category}`, `{number}`, `{server}` in an introduction. Unknown placeholders stay as typed. */
export function fillIntro(text: string, vars: { user: string; category: string; number: number; server: string }): string {
  return text.replace(/\{(user|category|number|server)\}/g, (_m, k: keyof typeof vars) => String(vars[k]));
}

// ---------- component ids ----------

/** Open: `tk:o:{panel}:{category}` for a button, `tk:o:{panel}:*` for the select menu. */
export const openButtonId = (panelId: string, categoryId: string): string => `tk:o:${panelId}:${categoryId}`;
export const openSelectId = (panelId: string): string => `tk:o:${panelId}:*`;
export const TICKET_ACTIONS = ['claim', 'unclaim', 'close', 'reopen', 'delete'] as const;
export type TicketAction = (typeof TICKET_ACTIONS)[number];
export const actionId = (action: TicketAction): string => `tk:a:${action}`;
/** The close reason form. */
export const CLOSE_MODAL_ID = 'tk:m:close';
export const CLOSE_REASON_FIELD = 'reason';

export type TicketComponent = { kind: 'open'; panelId: string; categoryId: string | null } | { kind: 'action'; action: TicketAction } | { kind: 'close_modal' };
export function parseTicketComponentId(id: string): TicketComponent | null {
  const open = /^tk:o:([a-z0-9]{6}):([a-z0-9]{6}|\*)$/.exec(id);
  if (open) return { kind: 'open', panelId: open[1]!, categoryId: open[2] === '*' ? null : open[2]! };
  const act = /^tk:a:([a-z]+)$/.exec(id);
  if (act && (TICKET_ACTIONS as readonly string[]).includes(act[1]!)) return { kind: 'action', action: act[1] as TicketAction };
  return id === CLOSE_MODAL_ID ? { kind: 'close_modal' } : null;
}

// ---------- who may do what ----------

export interface TicketActor {
  userId: string;
  roleIds: readonly string[];
  /** Administrator or Manage Channels in the ticket channel. */
  isAdmin: boolean;
}

/** Staff of a ticket: the server-wide staff roles plus the category's own roles. Admins are staff everywhere. */
export function staffRolesFor(settings: Pick<TicketSettings, 'staffRoleIds'>, category: Pick<TicketCategory, 'staffRoleIds'> | null): string[] {
  return [...new Set([...settings.staffRoleIds, ...(category?.staffRoleIds ?? [])])];
}
export function isTicketStaff(actor: TicketActor, staffRoleIds: readonly string[]): boolean {
  return actor.isAdmin || actor.roleIds.some((r) => staffRoleIds.includes(r));
}

export const PRIORITY_EMOJI: Record<TicketPriority, string> = { low: '🟢', normal: '🔵', high: '🟠', urgent: '🔴' };

/** Part 6D: the numbers of a settings change must be whole and in range (the zod schema checks the same bounds). */
export function validateTicketNumbers(s: Pick<TicketSettings, 'inactivityHours' | 'maxOpenPerUser'>): boolean {
  return Number.isInteger(s.inactivityHours) && s.inactivityHours >= 0 && s.inactivityHours <= TICKET_LIMITS.inactivityHoursMax && Number.isInteger(s.maxOpenPerUser) && s.maxOpenPerUser >= 1 && s.maxOpenPerUser <= TICKET_LIMITS.openPerUserMax;
}
