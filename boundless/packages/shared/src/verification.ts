/**
 * Member verification (Phase 3 item 5) as pure data and functions, so the bot, the API and the dashboard agree.
 * Idea: a new member gets the Unverified role (which hides every channel except the verification channel). Pressing the
 * panel button (button mode) or typing the code from a picture (captcha mode) swaps it for the Verified role.
 */

export const VERIFICATION_MODES = ['button', 'captcha'] as const;
export type VerificationMode = (typeof VERIFICATION_MODES)[number];

export const VERIFICATION_LIMITS = {
  attemptsMin: 1,
  attemptsMax: 10,
  defaultAttempts: 3,
  codeLengthMin: 4,
  codeLengthMax: 8,
  defaultCodeLength: 6,
  codeTtlMinSec: 60,
  codeTtlMaxSec: 900,
  defaultCodeTtlSec: 300,
  /** Kick members who never verify after this long. 0 turns the timeout off. */
  timeoutMaxMin: 10_080,
  defaultTimeoutMin: 30,
  /** After the last allowed wrong code with kickOnFailure off, the member must wait this long. */
  lockMinutes: 10,
  /** How many codes (first code plus new codes) one member may ask for inside the window. */
  codesPerWindow: { count: 6, windowSec: 600 },
  /** Wrong codes are remembered this long, so asking for a new code never gives fresh attempts. */
  strikeTtlSec: 3600,
  /** The unverified-role overwrite is applied to at most this many channels per setup run. */
  maxChannelsPerSetup: 500,
  /** One timeout sweep handles at most this many members. */
  tickBatch: 50,
} as const;

/** What can make Boundless ask a verified member to verify again. */
export const REVERIFY_SOURCES = ['impersonation', 'staffguard'] as const;
export type ReverifySource = (typeof REVERIFY_SOURCES)[number];

export interface VerificationSettings {
  mode: VerificationMode;
  /** Where the panel lives; the only channel unverified members can see. */
  channelId: string | null;
  /** The panel message, so setup can edit it instead of posting a second one. */
  panelMessageId: string | null;
  unverifiedRoleId: string | null;
  verifiedRoleId: string | null;
  maxAttempts: number;
  codeLength: number;
  codeTtlSec: number;
  /** Minutes a new member has to verify. 0 means no limit. */
  timeoutMinutes: number;
  /** Kick after too many wrong codes (otherwise a short lock-out). */
  kickOnFailure: boolean;
  /** Kick members who did not verify in time. */
  kickOnTimeout: boolean;
  /** Take the verified role back and ask again after these things. */
  reverifyOn: ReverifySource[];
}

export const DEFAULT_VERIFICATION_SETTINGS: VerificationSettings = {
  mode: 'button',
  channelId: null,
  panelMessageId: null,
  unverifiedRoleId: null,
  verifiedRoleId: null,
  maxAttempts: VERIFICATION_LIMITS.defaultAttempts,
  codeLength: VERIFICATION_LIMITS.defaultCodeLength,
  codeTtlSec: VERIFICATION_LIMITS.defaultCodeTtlSec,
  timeoutMinutes: VERIFICATION_LIMITS.defaultTimeoutMin,
  kickOnFailure: true,
  kickOnTimeout: true,
  reverifyOn: [],
};

const SNOWFLAKE = /^\d{15,25}$/;
const id = (v: unknown): string | null => (typeof v === 'string' && SNOWFLAKE.test(v) ? v : null);
const int = (v: unknown, min: number, max: number, fallback: number): number => (typeof v === 'number' && Number.isInteger(v) ? Math.min(max, Math.max(min, v)) : fallback);

/** Defensive read of stored settings: unknown or out-of-range values fall back to the defaults instead of throwing. */
export function normalizeVerificationSettings(raw: unknown): VerificationSettings {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const D = DEFAULT_VERIFICATION_SETTINGS;
  const L = VERIFICATION_LIMITS;
  const on = Array.isArray(o.reverifyOn) ? REVERIFY_SOURCES.filter((s) => (o.reverifyOn as unknown[]).includes(s)) : D.reverifyOn;
  return {
    mode: (VERIFICATION_MODES as readonly unknown[]).includes(o.mode) ? (o.mode as VerificationMode) : D.mode,
    channelId: id(o.channelId),
    panelMessageId: id(o.panelMessageId),
    unverifiedRoleId: id(o.unverifiedRoleId),
    verifiedRoleId: id(o.verifiedRoleId),
    maxAttempts: int(o.maxAttempts, L.attemptsMin, L.attemptsMax, D.maxAttempts),
    codeLength: int(o.codeLength, L.codeLengthMin, L.codeLengthMax, D.codeLength),
    codeTtlSec: int(o.codeTtlSec, L.codeTtlMinSec, L.codeTtlMaxSec, D.codeTtlSec),
    timeoutMinutes: int(o.timeoutMinutes, 0, L.timeoutMaxMin, D.timeoutMinutes),
    kickOnFailure: typeof o.kickOnFailure === 'boolean' ? o.kickOnFailure : D.kickOnFailure,
    kickOnTimeout: typeof o.kickOnTimeout === 'boolean' ? o.kickOnTimeout : D.kickOnTimeout,
    reverifyOn: [...on],
  };
}

/** Verification can only run once both roles and the channel exist. */
export function isVerificationConfigured(s: VerificationSettings): boolean {
  return s.channelId !== null && s.unverifiedRoleId !== null && s.verifiedRoleId !== null && s.unverifiedRoleId !== s.verifiedRoleId;
}

// ------------------------------------------------------------------ captcha text

/** Leaves out the pairs people mix up in a distorted picture (0/O, 1/I, 2/Z, 5/S, 8/B: only 8 is kept). Every character has a glyph in the bot's font. */
export const CAPTCHA_ALPHABET = 'ACEFHJKLMNPRTUWXY346789';

/** Draws a code with the given random-integer function (`rand(n)` returns 0..n-1), so tests can be deterministic. */
export function makeCaptchaCode(length: number, rand: (maxExclusive: number) => number): string {
  let out = '';
  for (let i = 0; i < length; i++) out += CAPTCHA_ALPHABET.charAt(rand(CAPTCHA_ALPHABET.length));
  return out;
}

/** What the member typed, reduced to what can be compared: upper case, no spaces or dashes. */
export function normalizeCaptchaAnswer(input: string): string {
  return input.normalize('NFKC').toUpperCase().replace(/[\s\-_.,]/g, '');
}

// ------------------------------------------------------------------ attempts

export interface AttemptState {
  /** Wrong codes so far (kept for an hour, across new codes). */
  strikes: number;
  maxAttempts: number;
}

export type AttemptVerdict = { kind: 'ok' } | { kind: 'wrong'; attemptsLeft: number } | { kind: 'exhausted' };

/** Decides what a code check means. `strikes` already includes this wrong answer when `correct` is false. */
export function judgeAttempt(correct: boolean, state: AttemptState): AttemptVerdict {
  if (correct) return { kind: 'ok' };
  return state.strikes >= state.maxAttempts ? { kind: 'exhausted' } : { kind: 'wrong', attemptsLeft: state.maxAttempts - state.strikes };
}

// ------------------------------------------------------------------ custom ids

export const VERIFICATION_ID_PREFIX = 'bnd:vf:';
export const VERIFICATION_ACTIONS = ['verify', 'enter', 'new', 'modal'] as const;
export type VerificationAction = (typeof VERIFICATION_ACTIONS)[number];
/** The text input inside the code modal. */
export const VERIFICATION_CODE_FIELD = 'code';

export function buildVerificationId(action: VerificationAction, guildId: string): string {
  return `${VERIFICATION_ID_PREFIX}${action}:${guildId}`;
}

export function parseVerificationId(customId: string): { action: VerificationAction; guildId: string } | null {
  if (!customId.startsWith(VERIFICATION_ID_PREFIX)) return null;
  const [action, guildId, ...rest] = customId.slice(VERIFICATION_ID_PREFIX.length).split(':');
  if (rest.length > 0 || !action || !guildId || !SNOWFLAKE.test(guildId)) return null;
  return (VERIFICATION_ACTIONS as readonly string[]).includes(action) ? { action: action as VerificationAction, guildId } : null;
}
