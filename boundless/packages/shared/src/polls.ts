/**
 * Polls (Phase 7 item 1). Pure rules only: option parsing, validation, vote selection, result math, the export file and the
 * component id, so the bot, the dashboard (15C) and the ChangeRequest processor (10C) agree. No zod here: the module settings
 * schema lives in moduleConfigs.ts. Votes and polls are stored in the database (see the bot's `polls/store.ts`).
 */
export const POLL_LIMITS = {
  questionMax: 250,
  optionsMin: 2,
  /** Discord's select menu holds 25, but a poll message with more than ten bars is hard to read. */
  optionsMax: 10,
  optionMax: 80,
  /** The most options one member may pick in a multiple-choice poll. */
  choicesMax: 10,
  durationMinMs: 60_000,
  durationMaxMs: 30 * 86_400_000,
  /** One member may change their vote this often on one poll (6 changes per 10 seconds). */
  voteMax: 6,
  voteWindowMs: 10_000,
  /** Settings: default duration in hours (0 means "no end time"). */
  defaultDurationHoursMax: 720,
  /** The export file stops here, so one huge poll cannot blow up memory. */
  exportMaxVoters: 50_000,
  /** How many ended polls `/poll list` shows besides the active ones. */
  listEnded: 10,
} as const;

export const DEFAULT_POLL_SETTINGS = {
  /** Used when `/poll create` is given no duration. 0 means the poll stays open until someone ends it. */
  defaultDurationHours: 24,
  /** Post a short message under the poll when it ends. */
  announceEnd: true,
} as const;

export interface PollSettings {
  defaultDurationHours: number;
  announceEnd: boolean;
}

/** Reads the settings from a stored module config, falling back to the defaults for anything missing or wrong. */
export function pollSettingsOf(raw: unknown): PollSettings {
  const r = (raw ?? {}) as { defaultDurationHours?: unknown; announceEnd?: unknown };
  const hours = r.defaultDurationHours;
  return {
    defaultDurationHours: typeof hours === 'number' && Number.isInteger(hours) && hours >= 0 && hours <= POLL_LIMITS.defaultDurationHoursMax ? hours : DEFAULT_POLL_SETTINGS.defaultDurationHours,
    announceEnd: typeof r.announceEnd === 'boolean' ? r.announceEnd : DEFAULT_POLL_SETTINGS.announceEnd,
  };
}

export type PollStatus = 'active' | 'ended';

/** What the engine, the renderer and the export need to know about a poll. */
export interface PollView {
  id: string;
  guildId: string;
  channelId: string;
  messageId: string | null;
  creatorId: string;
  question: string;
  options: string[];
  anonymous: boolean;
  /** 1 means single choice. */
  maxChoices: number;
  status: PollStatus;
  /** Epoch ms, or null when the poll has no end time. */
  endsAt: number | null;
  endedAt: number | null;
  createdAt: number;
}

export type PollIssue = 'question' | 'options_count' | 'option_length' | 'option_duplicate' | 'max_choices';

export interface PollDraft {
  question: string;
  options: string[];
  maxChoices: number;
}

// ---------- ids and component ids ----------

export const POLL_ID_PATTERN = /^[a-z0-9]{8}$/;
const ID_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

/** Eight characters, no look-alikes. The caller checks it is free (the database key is unique anyway). */
export function newPollId(random: () => number = Math.random): string {
  let out = '';
  for (let i = 0; i < 8; i++) out += ID_ALPHABET[Math.floor(random() * ID_ALPHABET.length)];
  return out;
}

/** The select menu on a poll message. */
export const pollVoteId = (pollId: string): string => `pl:v:${pollId}`;

/** Null for any id that is not a poll vote id, so other modules' components are never touched. */
export function parsePollComponentId(customId: string): { pollId: string } | null {
  const m = /^pl:v:([a-z0-9]{8})$/.exec(customId);
  return m ? { pollId: m[1]! } : null;
}

// ---------- parsing and validation ----------

/**
 * Splits `Pizza | Tacos | Sushi` (or one option per line) into trimmed, non-empty options. Control characters are removed.
 * Nothing is dropped silently except empty pieces: duplicates and over-long options are reported by `validatePoll`.
 */
export function parseOptions(text: string): string[] {
  // eslint-disable-next-line no-control-regex
  const clean = text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '');
  return clean
    .split(/[|\n]/)
    .map((o) => o.replace(/\s+/g, ' ').trim())
    .filter((o) => o.length > 0);
}

export function validatePoll(draft: PollDraft): PollIssue[] {
  const issues: PollIssue[] = [];
  if (typeof draft.question !== 'string' || draft.question.trim().length === 0 || draft.question.length > POLL_LIMITS.questionMax) issues.push('question');
  if (!Array.isArray(draft.options) || draft.options.length < POLL_LIMITS.optionsMin || draft.options.length > POLL_LIMITS.optionsMax) issues.push('options_count');
  else {
    if (draft.options.some((o) => typeof o !== 'string' || o.length === 0 || o.length > POLL_LIMITS.optionMax)) issues.push('option_length');
    if (new Set(draft.options.map((o) => o.toLowerCase())).size !== draft.options.length) issues.push('option_duplicate');
  }
  const count = Array.isArray(draft.options) ? draft.options.length : 0;
  if (!Number.isInteger(draft.maxChoices) || draft.maxChoices < 1 || draft.maxChoices > POLL_LIMITS.choicesMax || draft.maxChoices > Math.max(1, count)) issues.push('max_choices');
  return issues;
}

/**
 * Turns the values of a select menu (option numbers as text) into a clean list of option numbers: only numbers that exist,
 * each once, in ascending order. Null when something is not a valid option or more were chosen than the poll allows.
 * An empty list is valid: it removes the member's vote.
 */
export function normalizeSelection(poll: Pick<PollView, 'options' | 'maxChoices'>, values: readonly string[]): number[] | null {
  const picked = new Set<number>();
  for (const v of values) {
    if (!/^\d{1,2}$/.test(v)) return null;
    const n = Number(v);
    if (n >= poll.options.length) return null;
    picked.add(n);
  }
  if (picked.size > poll.maxChoices) return null;
  return [...picked].sort((a, b) => a - b);
}

// ---------- results ----------

export interface ResultRow {
  index: number;
  label: string;
  count: number;
  /** Share of the members who voted (not of all picks), rounded to a whole number. In a multiple-choice poll the rows can add up to more than 100. */
  percent: number;
}

export interface PollResults {
  rows: ResultRow[];
  /** Members who voted at least once. */
  voters: number;
  /** Option numbers with the most votes (empty when nobody voted). More than one means a tie. */
  winners: number[];
}

/** `counts[i]` is the number of votes for option `i`. Missing or negative entries count as 0. */
export function computeResults(options: readonly string[], counts: readonly number[], voters: number): PollResults {
  const safeVoters = Math.max(0, Math.trunc(voters));
  const rows = options.map((label, index) => {
    const count = Math.max(0, Math.trunc(counts[index] ?? 0));
    return { index, label, count, percent: safeVoters > 0 ? Math.min(100, Math.round((count / safeVoters) * 100)) : 0 };
  });
  const top = rows.reduce((m, r) => Math.max(m, r.count), 0);
  return { rows, voters: safeVoters, winners: top > 0 ? rows.filter((r) => r.count === top).map((r) => r.index) : [] };
}

/** `▰▰▰▱▱▱▱▱▱▱` for 30 percent at width 10. Always exactly `width` characters. */
export function renderBar(percent: number, width = 10): string {
  const filled = Math.max(0, Math.min(width, Math.round((Math.max(0, Math.min(100, percent)) / 100) * width)));
  return '▰'.repeat(filled) + '▱'.repeat(width - filled);
}

// ---------- export ----------

/**
 * One CSV cell. Quotes when needed, and a cell that would be read as a formula by a spreadsheet (starts with `=`, `+`, `-`, `@`,
 * tab or carriage return) gets a leading apostrophe, so an option called `=HYPERLINK(...)` can never run when the file is opened.
 */
export function csvCell(value: string | number): string {
  let s = String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export interface ExportVoter {
  /** Discord user id. Only passed for polls that are not anonymous. */
  userId: string;
  options: number[];
}

/**
 * The export file: a results table, and (only when the poll is not anonymous and voters are given) a second table with each
 * voter's choices. An anonymous poll's export never contains voter ids, whatever is passed in.
 */
export function buildPollCsv(poll: Pick<PollView, 'id' | 'question' | 'options' | 'anonymous' | 'status'>, results: PollResults, voters: readonly ExportVoter[] = []): string {
  const lines: string[] = [];
  lines.push(['poll', 'question', 'status', 'voters', 'anonymous'].map(csvCell).join(','));
  lines.push([poll.id, poll.question, poll.status, results.voters, poll.anonymous ? 'yes' : 'no'].map(csvCell).join(','));
  lines.push('');
  lines.push(['option_number', 'option', 'votes', 'percent_of_voters'].map(csvCell).join(','));
  for (const r of results.rows) lines.push([r.index + 1, r.label, r.count, r.percent].map(csvCell).join(','));
  if (!poll.anonymous && voters.length > 0) {
    lines.push('');
    lines.push(['user_id', 'chosen_options'].map(csvCell).join(','));
    for (const v of voters) lines.push([v.userId, v.options.map((i) => poll.options[i] ?? '').join(' | ')].map(csvCell).join(','));
  }
  return `${lines.join('\r\n')}\r\n`;
}
