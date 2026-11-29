import { cleanIdList } from './staffguard';

/**
 * AutoMod (Phase 4) as pure data and functions, so the bot, the API and the dashboard agree.
 * Part 4A: the rule contract, per-rule settings, the punishment ladder with decay. The rules themselves come in 4B and 4C.
 */

/** What can happen to a member, from mildest to hardest. `delete` removes the message and does nothing else. */
export const LADDER_ACTIONS = ['delete', 'warn', 'timeout', 'kick', 'ban'] as const;
export type LadderAction = (typeof LADDER_ACTIONS)[number];
/** A rule either climbs the server's ladder or always does one fixed thing. */
export const RULE_ACTIONS = ['ladder', ...LADDER_ACTIONS] as const;
export type RuleAction = (typeof RULE_ACTIONS)[number];

/** Modules that can own a rule. Anti-spam and anti-webhook are protected modules (Section 3 rule 5): their rules switch on and off with them. */
export const AUTOMOD_RULE_MODULES = ['automod', 'antispam', 'antiwebhook'] as const;
export type AutoModRuleModule = (typeof AUTOMOD_RULE_MODULES)[number];

export const AUTOMOD_LIMITS = {
  ladderStepsMax: 10,
  strikesMax: 100,
  strikeWeightMax: 5,
  /** Discord's own maximum for a timeout is 28 days. */
  timeoutMaxMinutes: 40_320,
  decayMinutesMin: 1,
  decayMinutesMax: 43_200,
  burstWindowSecMax: 60,
  exemptRolesMax: 50,
  exemptChannelsMax: 100,
  ruleWhitelistRolesMax: 50,
  ruleWhitelistChannelsMax: 100,
  rulesMax: 40,
  paramsJsonMax: 4_000,
  /** Log embeds per server per minute. Past this, actions still happen and are still recorded; only the embed is skipped. */
  logPerMinute: 30,
} as const;

export interface LadderStep {
  /** The step applies from this many strikes up to the next step. */
  strikes: number;
  action: LadderAction;
  /** Only for `timeout`. */
  timeoutMinutes: number;
}

export const DEFAULT_LADDER: readonly LadderStep[] = [
  { strikes: 1, action: 'delete', timeoutMinutes: 0 },
  { strikes: 2, action: 'warn', timeoutMinutes: 0 },
  { strikes: 3, action: 'timeout', timeoutMinutes: 10 },
  { strikes: 5, action: 'timeout', timeoutMinutes: 60 },
  { strikes: 7, action: 'kick', timeoutMinutes: 0 },
  { strikes: 10, action: 'ban', timeoutMinutes: 0 },
];

export interface AutoModSettings {
  /** One strike leaves every this many minutes (see `applyDecay`). */
  decayMinutes: number;
  ladder: LadderStep[];
  /** Members with Administrator skip AutoMod. */
  exemptAdministrators: boolean;
  exemptRoleIds: string[];
  exemptChannelIds: string[];
  /** Tell the member (DM) what happened. Closed DMs are fine. */
  dmUser: boolean;
  /** Where AutoMod log embeds go. Null: the server's main log channel. */
  logChannelId: string | null;
  /** After a member is dealt with, further rule hits inside this many seconds only delete the message (no new strike, sanction or log). 0 turns it off. */
  burstWindowSec: number;
  rules: Record<string, StoredRuleSettings>;
}

/** What is stored for one rule. Every field is optional: what is missing comes from the rule's own defaults. */
export interface StoredRuleSettings {
  enabled?: boolean;
  action?: RuleAction;
  timeoutMinutes?: number;
  deleteMessage?: boolean;
  strikeWeight?: number;
  whitelistRoleIds?: string[];
  whitelistChannelIds?: string[];
  /** Rule-specific thresholds. The rule's own schema checks them. */
  params?: Record<string, unknown>;
}

export const DEFAULT_AUTOMOD_SETTINGS: AutoModSettings = {
  decayMinutes: 720,
  ladder: DEFAULT_LADDER.map((s) => ({ ...s })),
  exemptAdministrators: true,
  exemptRoleIds: [],
  exemptChannelIds: [],
  dmUser: true,
  logChannelId: null,
  burstWindowSec: 8,
  rules: {},
};

export const RULE_ID_PATTERN = /^[a-z][a-z0-9_]{1,31}$/;

function intIn(v: unknown, min: number, max: number, fallback: number): number {
  return typeof v === 'number' && Number.isInteger(v) ? Math.min(max, Math.max(min, v)) : fallback;
}
const isAction = (v: unknown): v is LadderAction => typeof v === 'string' && (LADDER_ACTIONS as readonly string[]).includes(v);
const isRuleAction = (v: unknown): v is RuleAction => typeof v === 'string' && (RULE_ACTIONS as readonly string[]).includes(v);
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Cleans a ladder: bad steps dropped, strikes clamped, one step per strike count (the later one wins), sorted, at most 10.
 * An empty or unusable ladder becomes the default one. A ladder may start above 1 strike: below its first step a hit only deletes.
 */
export function normalizeLadder(raw: unknown): LadderStep[] {
  if (!Array.isArray(raw)) return DEFAULT_LADDER.map((s) => ({ ...s }));
  const byStrikes = new Map<number, LadderStep>();
  for (const item of raw) {
    if (!isRecord(item) || !isAction(item.action)) continue;
    // A step with an out-of-range strike count is dropped, never clamped: "0 strikes: ban" must not become "1 strike: ban".
    const strikes = item.strikes;
    if (typeof strikes !== 'number' || !Number.isInteger(strikes) || strikes < 1 || strikes > AUTOMOD_LIMITS.strikesMax) continue;
    const timeoutMinutes = item.action === 'timeout' ? intIn(item.timeoutMinutes, 1, AUTOMOD_LIMITS.timeoutMaxMinutes, 10) : 0;
    byStrikes.set(strikes, { strikes, action: item.action, timeoutMinutes });
  }
  const steps = [...byStrikes.values()].sort((a, b) => a.strikes - b.strikes).slice(0, AUTOMOD_LIMITS.ladderStepsMax);
  return steps.length > 0 ? steps : DEFAULT_LADDER.map((s) => ({ ...s }));
}

function normalizeStoredRule(raw: unknown): StoredRuleSettings {
  if (!isRecord(raw)) return {};
  const out: StoredRuleSettings = {};
  if (typeof raw.enabled === 'boolean') out.enabled = raw.enabled;
  if (isRuleAction(raw.action)) out.action = raw.action;
  if (raw.timeoutMinutes !== undefined) out.timeoutMinutes = intIn(raw.timeoutMinutes, 1, AUTOMOD_LIMITS.timeoutMaxMinutes, 10);
  if (typeof raw.deleteMessage === 'boolean') out.deleteMessage = raw.deleteMessage;
  if (raw.strikeWeight !== undefined) out.strikeWeight = intIn(raw.strikeWeight, 1, AUTOMOD_LIMITS.strikeWeightMax, 1);
  if (raw.whitelistRoleIds !== undefined) out.whitelistRoleIds = cleanIdList(raw.whitelistRoleIds, AUTOMOD_LIMITS.ruleWhitelistRolesMax);
  if (raw.whitelistChannelIds !== undefined) out.whitelistChannelIds = cleanIdList(raw.whitelistChannelIds, AUTOMOD_LIMITS.ruleWhitelistChannelsMax);
  if (isRecord(raw.params)) out.params = raw.params;
  return out;
}

/** Turns whatever is stored for the `automod` module into clean settings. Never throws: bad values fall back to defaults. */
export function normalizeAutoModSettings(raw: unknown): AutoModSettings {
  const d = DEFAULT_AUTOMOD_SETTINGS;
  const r = isRecord(raw) ? raw : {};
  const rules: Record<string, StoredRuleSettings> = {};
  if (isRecord(r.rules)) {
    for (const [id, value] of Object.entries(r.rules)) {
      if (!RULE_ID_PATTERN.test(id) || Object.keys(rules).length >= AUTOMOD_LIMITS.rulesMax) continue;
      rules[id] = normalizeStoredRule(value);
    }
  }
  const logChannelId = typeof r.logChannelId === 'string' && /^\d{15,25}$/.test(r.logChannelId) ? r.logChannelId : null;
  return {
    decayMinutes: intIn(r.decayMinutes, AUTOMOD_LIMITS.decayMinutesMin, AUTOMOD_LIMITS.decayMinutesMax, d.decayMinutes),
    ladder: normalizeLadder(r.ladder),
    exemptAdministrators: typeof r.exemptAdministrators === 'boolean' ? r.exemptAdministrators : d.exemptAdministrators,
    exemptRoleIds: cleanIdList(r.exemptRoleIds, AUTOMOD_LIMITS.exemptRolesMax),
    exemptChannelIds: cleanIdList(r.exemptChannelIds, AUTOMOD_LIMITS.exemptChannelsMax),
    dmUser: typeof r.dmUser === 'boolean' ? r.dmUser : d.dmUser,
    logChannelId,
    burstWindowSec: intIn(r.burstWindowSec, 0, AUTOMOD_LIMITS.burstWindowSecMax, d.burstWindowSec),
    rules,
  };
}

// ---------------------------------------------------------------- per-rule settings

/** What a rule says about itself. The server's stored settings override it field by field. */
export interface RuleDefaults {
  id: string;
  module: AutoModRuleModule;
  enabledByDefault: boolean;
  defaultAction: RuleAction;
  defaultTimeoutMinutes: number;
  defaultDeleteMessage: boolean;
}

export interface RuleSettings {
  enabled: boolean;
  action: RuleAction;
  timeoutMinutes: number;
  deleteMessage: boolean;
  strikeWeight: number;
  whitelistRoleIds: string[];
  whitelistChannelIds: string[];
  params: Record<string, unknown>;
}

export function resolveRuleSettings(defaults: RuleDefaults, stored: StoredRuleSettings | undefined): RuleSettings {
  const s = stored ?? {};
  return {
    enabled: s.enabled ?? defaults.enabledByDefault,
    action: s.action ?? defaults.defaultAction,
    timeoutMinutes: s.timeoutMinutes ?? defaults.defaultTimeoutMinutes,
    deleteMessage: s.deleteMessage ?? defaults.defaultDeleteMessage,
    strikeWeight: s.strikeWeight ?? 1,
    whitelistRoleIds: s.whitelistRoleIds ?? [],
    whitelistChannelIds: s.whitelistChannelIds ?? [],
    params: s.params ?? {},
  };
}

/** A message in a whitelisted channel (or in a thread of one), or from a member with a whitelisted role, is skipped by that rule. */
export function isRuleWhitelisted(s: Pick<RuleSettings, 'whitelistRoleIds' | 'whitelistChannelIds'>, channelId: string, parentChannelId: string | null, roleIds: readonly string[]): boolean {
  if (s.whitelistChannelIds.includes(channelId) || (parentChannelId !== null && s.whitelistChannelIds.includes(parentChannelId))) return true;
  return s.whitelistRoleIds.length > 0 && roleIds.some((r) => s.whitelistRoleIds.includes(r));
}

// ---------------------------------------------------------------- strikes, decay, ladder

/** A member's strike count. `at` is the moment the count was last brought up to date (ms). */
export interface StrikeState {
  count: number;
  at: number;
}

/**
 * Decay: one strike leaves every `decayMinutes`. Time that has not added up to a whole step carries over (`at` moves forward by
 * whole steps only), so checking often never changes the result. A count that reaches 0 restarts the clock.
 */
export function applyDecay(state: StrikeState, now: number, decayMinutes: number): StrikeState {
  const stepMs = Math.max(1, decayMinutes) * 60_000;
  if (state.count <= 0) return { count: 0, at: now };
  const elapsed = Math.max(0, now - state.at);
  const steps = Math.floor(elapsed / stepMs);
  if (steps === 0) return { count: state.count, at: state.at };
  const count = Math.max(0, state.count - steps);
  return count === 0 ? { count: 0, at: now } : { count, at: state.at + steps * stepMs };
}

/** Adds strikes after decaying. The count is capped so a long flood cannot build a debt that never decays. */
export function addStrikes(state: StrikeState | null, weight: number, now: number, decayMinutes: number): StrikeState {
  const current = applyDecay(state ?? { count: 0, at: now }, now, decayMinutes);
  const count = Math.min(AUTOMOD_LIMITS.strikesMax, current.count + Math.max(1, weight));
  return { count, at: current.count === 0 ? now : current.at };
}

/** How long a stored count stays useful: until it would have fully decayed. Used as the Redis TTL. */
export function strikeTtlMs(state: StrikeState, decayMinutes: number): number {
  return Math.max(1, state.count) * Math.max(1, decayMinutes) * 60_000 + 3_600_000;
}

/** The step for a strike count: the highest step at or below it. Below the first step a hit only deletes. */
export function stepFor(strikes: number, ladder: readonly LadderStep[]): LadderStep {
  let found: LadderStep | null = null;
  for (const step of ladder) if (step.strikes <= strikes) found = step;
  return found ?? { strikes: 0, action: 'delete', timeoutMinutes: 0 };
}

/** The next harder step above the current count, for the log ("next: timeout at 3 strikes"). Null at the top of the ladder. */
export function nextStep(strikes: number, ladder: readonly LadderStep[]): LadderStep | null {
  return ladder.find((s) => s.strikes > strikes) ?? null;
}

/** The action to take for one rule hit, from the rule's settings and the member's new strike count. */
export function decideLadderAction(rule: Pick<RuleSettings, 'action' | 'timeoutMinutes'>, strikes: number | null, ladder: readonly LadderStep[]): { action: LadderAction; timeoutMinutes: number; viaLadder: boolean } {
  if (rule.action === 'ladder') {
    const step = stepFor(strikes ?? 1, ladder);
    return { action: step.action, timeoutMinutes: step.timeoutMinutes, viaLadder: true };
  }
  return { action: rule.action, timeoutMinutes: rule.action === 'timeout' ? rule.timeoutMinutes : 0, viaLadder: false };
}
