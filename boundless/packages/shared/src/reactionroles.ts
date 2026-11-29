/**
 * Reaction roles (Phase 6 item 1): a panel message where members pick roles with reactions, buttons or a select menu.
 * Pure rules only (validation, emoji parsing, the role-change planner), so the bot, the dashboard and the ChangeRequest processor agree.
 * No zod here: the stored shape is checked in moduleConfigs.ts with `validatePanel`.
 */
export const RR_LIMITS = {
  /** Buttons and select options: Discord allows 25. */
  rolesPerPanel: 25,
  /** Discord allows 20 different reactions on one message. */
  reactionsPerPanel: 20,
  titleMax: 256,
  descriptionMax: 3000,
  labelMax: 80,
  requiredRolesMax: 10,
  /** One member may change roles on one panel this often (8 changes per 10 seconds). */
  memberMax: 8,
  memberWindowMs: 10_000,
} as const;

export const RR_TYPES = ['reaction', 'button', 'select'] as const;
export type PanelType = (typeof RR_TYPES)[number];
/** toggle: pick again to remove. unique: only one role of the panel at a time. add: roles are only ever added. */
export const RR_MODES = ['toggle', 'unique', 'add'] as const;
export type PanelMode = (typeof RR_MODES)[number];

export interface PanelRole {
  roleId: string;
  /** Canonical form from `parseEmoji(...).display`. Required for reaction panels. */
  emoji: string | null;
  /** Button text or select option text. */
  label: string | null;
}

export interface ReactionPanel {
  /** Six lowercase letters or digits. Part of every button's id. */
  id: string;
  enabled: boolean;
  type: PanelType;
  mode: PanelMode;
  channelId: string;
  /** The panel message once it is published. */
  messageId: string | null;
  title: string | null;
  description: string | null;
  color: number | null;
  roles: PanelRole[];
  /** At most this many roles from the panel at once (toggle and add modes). Null means no limit. */
  maxRoles: number | null;
  /** The member needs at least one of these roles to use the panel. Empty means everyone. */
  requiredRoleIds: string[];
  createdBy: string | null;
  createdAt: number;
}

export type PanelIssue = 'id' | 'type' | 'mode' | 'channel' | 'message' | 'title' | 'description' | 'color' | 'roles' | 'role_duplicate' | 'emoji' | 'label' | 'max_roles' | 'required';
export type PublishIssue = 'no_roles' | 'emoji_required' | 'label_required';

export const PANEL_ID_PATTERN = /^[a-z0-9]{6}$/;
const SNOWFLAKE = /^\d{17,20}$/;
const ID_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

export function newPanelId(random: () => number = Math.random): string {
  let out = '';
  for (let i = 0; i < 6; i++) out += ID_ALPHABET[Math.floor(random() * ID_ALPHABET.length)];
  return out;
}

// ---------- emoji ----------

export interface ParsedEmoji {
  /** What Discord sends back when a member reacts: the id of a custom emoji, or the unicode text without the variation selector. */
  key: string;
  /** For the REST reaction routes (not yet URL-encoded). */
  api: string;
  /** The form that is stored and shown. */
  display: string;
  id: string | null;
  name: string;
  animated: boolean;
}

const CUSTOM_EMOJI = /^<(a?):([A-Za-z0-9_]{2,32}):(\d{17,20})>$/;
const UNICODE_EMOJI = /^(?:[\p{Extended_Pictographic}\p{Emoji_Modifier}\u200d\ufe0f]|[\u{1F1E6}-\u{1F1FF}]|[0-9#*]\ufe0f?\u20e3)+$/u;

export const emojiKey = (name: string): string => name.replace(/\ufe0f/g, '');

/** `<:name:id>`, `<a:name:id>` or a unicode emoji. Null for anything else. */
export function parseEmoji(input: string): ParsedEmoji | null {
  const text = input.trim();
  const c = CUSTOM_EMOJI.exec(text);
  if (c) return { key: c[3]!, api: `${c[2]}:${c[3]}`, display: text, id: c[3]!, name: c[2]!, animated: c[1] === 'a' };
  if (text.length > 0 && text.length <= 16 && UNICODE_EMOJI.test(text)) return { key: emojiKey(text), api: text, display: text, id: null, name: text, animated: false };
  return null;
}

/** The key for matching a reaction event (`emoji.id ?? emoji.name`) against stored emoji. */
export function reactionKey(emoji: { id: string | null; name: string | null }): string | null {
  return emoji.id ?? (emoji.name ? emojiKey(emoji.name) : null);
}

export function findRoleByEmoji(panel: Pick<ReactionPanel, 'roles'>, key: string): PanelRole | null {
  return panel.roles.find((r) => r.emoji && parseEmoji(r.emoji)?.key === key) ?? null;
}

// ---------- validation ----------

export function validatePanel(p: ReactionPanel): PanelIssue[] {
  const issues: PanelIssue[] = [];
  if (typeof p.id !== 'string' || !PANEL_ID_PATTERN.test(p.id)) issues.push('id');
  if (!RR_TYPES.includes(p.type)) issues.push('type');
  if (!RR_MODES.includes(p.mode)) issues.push('mode');
  if (typeof p.channelId !== 'string' || !SNOWFLAKE.test(p.channelId)) issues.push('channel');
  if (p.messageId !== null && (typeof p.messageId !== 'string' || !SNOWFLAKE.test(p.messageId))) issues.push('message');
  if (p.title !== null && (typeof p.title !== 'string' || p.title.length === 0 || p.title.length > RR_LIMITS.titleMax)) issues.push('title');
  if (p.description !== null && (typeof p.description !== 'string' || p.description.length === 0 || p.description.length > RR_LIMITS.descriptionMax)) issues.push('description');
  if (p.color !== null && (!Number.isInteger(p.color) || p.color < 0 || p.color > 0xffffff)) issues.push('color');
  const cap = p.type === 'reaction' ? RR_LIMITS.reactionsPerPanel : RR_LIMITS.rolesPerPanel;
  if (!Array.isArray(p.roles) || p.roles.length > cap || p.roles.some((r) => !r || typeof r.roleId !== 'string' || !SNOWFLAKE.test(r.roleId))) issues.push('roles');
  else {
    if (new Set(p.roles.map((r) => r.roleId)).size !== p.roles.length) issues.push('role_duplicate');
    if (p.roles.some((r) => r.emoji !== null && !parseEmoji(r.emoji))) issues.push('emoji');
    if (p.roles.some((r) => r.label !== null && (typeof r.label !== 'string' || r.label.length === 0 || r.label.length > RR_LIMITS.labelMax))) issues.push('label');
    const emojiKeys = p.roles.filter((r) => r.emoji).map((r) => parseEmoji(r.emoji!)?.key);
    if (new Set(emojiKeys).size !== emojiKeys.length && !issues.includes('emoji')) issues.push('emoji'); // two roles on one emoji could not be told apart
  }
  if (p.maxRoles !== null && (!Number.isInteger(p.maxRoles) || p.maxRoles < 1 || p.maxRoles > RR_LIMITS.rolesPerPanel)) issues.push('max_roles');
  if (!Array.isArray(p.requiredRoleIds) || p.requiredRoleIds.length > RR_LIMITS.requiredRolesMax || p.requiredRoleIds.some((r) => !SNOWFLAKE.test(r))) issues.push('required');
  return issues;
}

/** What is still missing before the panel message can be posted. */
export function publishIssues(p: Pick<ReactionPanel, 'type' | 'roles'>): PublishIssue[] {
  if (p.roles.length === 0) return ['no_roles'];
  if (p.type === 'reaction' && p.roles.some((r) => !r.emoji)) return ['emoji_required'];
  if (p.type !== 'reaction' && p.roles.some((r) => !r.label && !r.emoji)) return ['label_required'];
  return [];
}

export function rawPanels(raw: unknown): unknown[] {
  const list = (raw as { panels?: unknown } | null | undefined)?.panels;
  return Array.isArray(list) ? list : [];
}

/** Valid panels only. Rows that cannot be read are ignored here (and left alone in storage); duplicate ids keep the first. */
export function normalizePanels(raw: unknown): ReactionPanel[] {
  const seen = new Set<string>();
  const out: ReactionPanel[] = [];
  for (const row of rawPanels(raw)) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Partial<ReactionPanel>;
    const p: ReactionPanel = {
      id: typeof r.id === 'string' ? r.id : '',
      enabled: r.enabled !== false,
      type: (r.type ?? 'button') as PanelType,
      mode: (r.mode ?? 'toggle') as PanelMode,
      channelId: typeof r.channelId === 'string' ? r.channelId : '',
      messageId: r.messageId ?? null,
      title: r.title ?? null,
      description: r.description ?? null,
      color: r.color ?? null,
      roles: Array.isArray(r.roles) ? r.roles.map((x) => ({ roleId: x?.roleId, emoji: x?.emoji ?? null, label: x?.label ?? null })) : [],
      maxRoles: r.maxRoles ?? null,
      requiredRoleIds: r.requiredRoleIds ?? [],
      createdBy: r.createdBy ?? null,
      createdAt: r.createdAt ?? 0,
    };
    if (validatePanel(p).length > 0 || seen.has(p.id)) continue;
    seen.add(p.id);
    out.push(p);
  }
  return out;
}

// ---------- component ids ----------

/** `rr:{panel}:{roleId}` for a button, `rr:{panel}:*` for the select menu. */
export const buttonId = (panelId: string, roleId: string): string => `rr:${panelId}:${roleId}`;
export const selectId = (panelId: string): string => `rr:${panelId}:*`;
export function parseComponentId(id: string): { panelId: string; roleId: string | null } | null {
  const m = /^rr:([a-z0-9]{6}):(\d{17,20}|\*)$/.exec(id);
  return m ? { panelId: m[1]!, roleId: m[2] === '*' ? null : m[2]! } : null;
}

// ---------- the planner ----------

export type RoleRequest = { kind: 'toggle' | 'grant' | 'revoke'; roleId: string } | { kind: 'select'; roleIds: readonly string[] };
export interface RoleChangePlan {
  add: string[];
  remove: string[];
  blocked: 'unknown_role' | 'limit' | null;
}

export function meetsRequirement(requiredRoleIds: readonly string[], memberRoleIds: readonly string[]): boolean {
  return requiredRoleIds.length === 0 || requiredRoleIds.some((r) => memberRoleIds.includes(r));
}

/**
 * What to add and remove for one request, given the roles the member holds.
 *  toggle  = a button press (flips the role); grant = a reaction added; revoke = a reaction removed; select = the menu's chosen set.
 * Modes: `toggle` flips, `unique` keeps one role of the panel, `add` never removes. `maxRoles` caps how many panel roles a member may hold.
 */
export function planRoleChange(panel: Pick<ReactionPanel, 'mode' | 'maxRoles' | 'roles'>, held: readonly string[], req: RoleRequest): RoleChangePlan {
  const panelIds = panel.roles.map((r) => r.roleId);
  const heldPanel = panelIds.filter((id) => held.includes(id));
  const none: RoleChangePlan = { add: [], remove: [], blocked: null };
  const capped = (adding: number): boolean => panel.mode !== 'unique' && panel.maxRoles !== null && heldPanel.length + adding > panel.maxRoles;

  if (req.kind === 'select') {
    let desired = [...new Set(req.roleIds.filter((id) => panelIds.includes(id)))];
    if (panel.mode === 'unique') desired = desired.slice(0, 1);
    if (panel.mode !== 'unique' && panel.maxRoles !== null && desired.length > panel.maxRoles) return { ...none, blocked: 'limit' };
    return { add: desired.filter((id) => !heldPanel.includes(id)), remove: panel.mode === 'add' ? [] : heldPanel.filter((id) => !desired.includes(id)), blocked: null };
  }

  if (!panelIds.includes(req.roleId)) return { ...none, blocked: 'unknown_role' };
  const has = heldPanel.includes(req.roleId);
  const others = heldPanel.filter((id) => id !== req.roleId);
  if (req.kind === 'revoke') return has && panel.mode !== 'add' ? { ...none, remove: [req.roleId] } : none;
  if (has) return req.kind === 'toggle' && panel.mode !== 'add' ? { ...none, remove: [req.roleId] } : none;
  if (panel.mode === 'unique') return { add: [req.roleId], remove: others, blocked: null };
  return capped(1) ? { ...none, blocked: 'limit' } : { ...none, add: [req.roleId] };
}
