import { cleanIdList } from './staffguard';

/**
 * Anti-impersonation (Phase 3 item 4) as pure data and functions, so the bot, the API and the dashboard agree.
 * A member whose name or picture copies a staff member's is reported, and optionally renamed or kicked.
 */

export const IMPERSONATION_LIMITS = {
  /** Staff remembered per server. Beyond this the extra staff are not compared against. */
  maxStaff: 500,
  staffRolesMax: 25,
  ignoredUsersMax: 25,
  scanMembersDefault: 5_000,
  scanMembersMin: 1_000,
  scanMembersMax: 10_000,
  /** The remembered staff list is rebuilt from Discord this often. */
  rescanHours: 6,
  /** The remembered list is forgotten after this long without a refresh. */
  indexTtlDays: 7,
  /** A name shorter than this (after normalizing) is never compared: too many people share it. */
  minNameLength: 3,
  /** Near matches (a letter or two different) are only looked for in names at least this long. */
  minFuzzyLength: 5,
} as const;

export const IMPERSONATION_ACTIONS = ['alert', 'rename', 'kick'] as const;
export type ImpersonationAction = (typeof IMPERSONATION_ACTIONS)[number];
/** `high` acts only on confident matches; `any` also acts on medium ones. */
export const IMPERSONATION_ACT_ON = ['high', 'any'] as const;
export type ImpersonationActOn = (typeof IMPERSONATION_ACT_ON)[number];

export interface ImpersonationSettings {
  /** What happens to a match. Alerting always happens; rename and kick are on top of it. */
  action: ImpersonationAction;
  actOn: ImpersonationActOn;
  /** Also compare profile pictures. */
  checkAvatars: boolean;
  /** Roles that make a member staff, besides anyone holding a staff permission. */
  staffRoleIds: string[];
  /** Members never checked (for example a known alt of a staff member). */
  ignoredUserIds: string[];
  /** How many members the staff scan reads at most. */
  scanMaxMembers: number;
}

export const DEFAULT_IMPERSONATION_SETTINGS: ImpersonationSettings = {
  action: 'alert',
  actOn: 'high',
  checkAvatars: true,
  staffRoleIds: [],
  ignoredUserIds: [],
  scanMaxMembers: IMPERSONATION_LIMITS.scanMembersDefault,
};

export function normalizeImpersonationSettings(raw: unknown): ImpersonationSettings {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const d = DEFAULT_IMPERSONATION_SETTINGS;
  const scan = o.scanMaxMembers;
  return {
    action: (IMPERSONATION_ACTIONS as readonly unknown[]).includes(o.action) ? (o.action as ImpersonationAction) : d.action,
    actOn: (IMPERSONATION_ACT_ON as readonly unknown[]).includes(o.actOn) ? (o.actOn as ImpersonationActOn) : d.actOn,
    checkAvatars: typeof o.checkAvatars === 'boolean' ? o.checkAvatars : d.checkAvatars,
    staffRoleIds: cleanIdList(o.staffRoleIds, IMPERSONATION_LIMITS.staffRolesMax),
    ignoredUserIds: cleanIdList(o.ignoredUserIds, IMPERSONATION_LIMITS.ignoredUsersMax),
    scanMaxMembers: typeof scan === 'number' && Number.isInteger(scan) ? Math.min(IMPERSONATION_LIMITS.scanMembersMax, Math.max(IMPERSONATION_LIMITS.scanMembersMin, scan)) : d.scanMaxMembers,
  };
}

// ------------------------------------------------------------------ name normalizing

/** Letters from other alphabets that look like a Latin letter. Mathematical and full-width forms are handled by NFKC, not listed here. */
const HOMOGLYPHS: Readonly<Record<string, string>> = {
  // Cyrillic (and a few Armenian and Cherokee-like shapes)
  а: 'a', в: 'b', с: 'c', ԁ: 'd', е: 'e', ё: 'e', һ: 'h', н: 'h', і: 'i', ї: 'i', ј: 'j', к: 'k', м: 'm', о: 'o', р: 'p', ԛ: 'q', ѕ: 's', т: 't', у: 'y', х: 'x', ѵ: 'v', ԝ: 'w', ӏ: 'l', ց: 'g', օ: 'o', ս: 'u',
  // Greek
  α: 'a', β: 'b', ε: 'e', ι: 'i', κ: 'k', ν: 'v', ο: 'o', ρ: 'p', τ: 't', υ: 'u', χ: 'x', γ: 'y', ω: 'w', η: 'n',
  // Small capitals and IPA letters
  ᴀ: 'a', ʙ: 'b', ᴄ: 'c', ᴅ: 'd', ᴇ: 'e', ꜰ: 'f', ɢ: 'g', ʜ: 'h', ɪ: 'i', ᴊ: 'j', ᴋ: 'k', ʟ: 'l', ᴍ: 'm', ɴ: 'n', ᴏ: 'o', ᴘ: 'p', ʀ: 'r', ꜱ: 's', ᴛ: 't', ᴜ: 'u', ᴠ: 'v', ᴡ: 'w', ʏ: 'y', ᴢ: 'z', ı: 'i', ɡ: 'g',
  // Digits and symbols used as letters
  '0': 'o', '1': 'l', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '@': 'a', $: 's', '!': 'l', '|': 'l',
};

const MARKS_ON_COMMON_SCRIPTS = /(\p{Script=Latin}|\p{Script=Cyrillic}|\p{Script=Greek})\p{M}+/gu;
const INVISIBLE = /[\p{Cf}\p{Cc}]/gu;
const KEEP = /[\p{L}\p{N}]/u;

/**
 * Reduces a name to a "skeleton": the same for names that look alike. It turns styled and full-width letters into plain ones (NFKC),
 * drops accents and zalgo marks on Latin, Greek and Cyrillic letters, maps lookalike letters and digits to one Latin letter, treats
 * i, l, 1 and | as the same letter, and removes spaces, dots, underscores and every other symbol. `rn` reads as `m` and `vv` as `w`.
 */
export function skeleton(name: string): string {
  let s = name.normalize('NFKC').toLowerCase().replace(INVISIBLE, '');
  s = s.normalize('NFD').replace(MARKS_ON_COMMON_SCRIPTS, '$1').normalize('NFC');
  let out = '';
  for (const ch of s) {
    const mapped = HOMOGLYPHS[ch] ?? ch;
    for (const c of mapped) {
      const letter = c === 'i' ? 'l' : c;
      if (KEEP.test(letter)) out += letter;
    }
  }
  return out.replace(/rn/g, 'm').replace(/vv/g, 'w');
}

/** Edit distance, giving up (returning max + 1) as soon as it must exceed `max`. */
export function boundedLevenshtein(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j += 1) {
      const v = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      cur.push(v);
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    prev = cur;
  }
  return prev[b.length]!;
}

/** How many letters may differ for a near match: none for short names, one for most, two for long ones. */
export function fuzzyBudget(length: number): number {
  return length >= 12 ? 2 : length >= IMPERSONATION_LIMITS.minFuzzyLength ? 1 : 0;
}

export type NameMatch = 'exact' | 'near';

/** Compares two skeletons. Skeletons below the minimum length never match. */
export function compareSkeletons(a: string, b: string): NameMatch | null {
  const shortest = Math.min(a.length, b.length);
  if (shortest < IMPERSONATION_LIMITS.minNameLength) return null;
  if (a === b) return 'exact';
  const budget = fuzzyBudget(shortest);
  return budget > 0 && boundedLevenshtein(a, b, budget) <= budget ? 'near' : null;
}

// ------------------------------------------------------------------ staff directory and findings

/** One staff member as remembered for comparing. Stored as JSON in Redis. */
export interface StaffEntry {
  id: string;
  /** What the alert calls them (nickname, else display name, else username). */
  label: string;
  /** Skeletons of their username, display name and nickname. */
  skeletons: string[];
  /** The profile picture hash they show in the server. Null for the default picture. */
  avatar: string | null;
}

export interface MemberNames {
  username: string;
  globalName: string | null;
  nick: string | null;
}

export function namesOf(m: MemberNames): string[] {
  return [m.username, m.globalName, m.nick].filter((n): n is string => typeof n === 'string' && n.trim() !== '');
}

export function buildStaffEntry(m: MemberNames & { id: string; avatar: string | null }): StaffEntry {
  const skeletons = [...new Set(namesOf(m).map(skeleton).filter((s) => s.length >= IMPERSONATION_LIMITS.minNameLength))];
  return { id: m.id, label: (m.nick ?? m.globalName ?? m.username).slice(0, 100), skeletons, avatar: m.avatar };
}

const ID = /^\d{15,25}$/;

export function parseStaffEntry(raw: string | null | undefined): StaffEntry | null {
  if (!raw) return null;
  try {
    const o = JSON.parse(raw) as Record<string, unknown> | null;
    if (!o || typeof o !== 'object') return null;
    const { id, label, skeletons, avatar } = o;
    if (typeof id !== 'string' || !ID.test(id) || typeof label !== 'string' || !Array.isArray(skeletons) || !skeletons.every((s) => typeof s === 'string')) return null;
    if (avatar !== null && typeof avatar !== 'string') return null;
    return { id, label, skeletons: skeletons as string[], avatar };
  } catch {
    return null;
  }
}

export type Severity = 'high' | 'medium';

export interface ImpersonationFinding {
  staffId: string;
  staffLabel: string;
  severity: Severity;
  name: NameMatch | null;
  avatar: boolean;
  /** The member's own name that matched (as written), for the alert. */
  matchedName: string | null;
}

export interface CandidateFacts extends MemberNames {
  userId: string;
  avatar: string | null;
}

/**
 * The staff member this account most looks like, or null.
 * high   = same name once lookalike letters are normalized, or a near name with the same picture;
 * medium = a near name alone, or the same picture alone.
 */
export function assessImpersonation(candidate: CandidateFacts, staff: readonly StaffEntry[], settings: Pick<ImpersonationSettings, 'checkAvatars'>): ImpersonationFinding | null {
  const own = namesOf(candidate)
    .map((raw) => ({ raw, sk: skeleton(raw) }))
    .filter((n) => n.sk.length >= IMPERSONATION_LIMITS.minNameLength);
  let best: ImpersonationFinding | null = null;
  const rank = (f: ImpersonationFinding): number => (f.severity === 'high' ? 4 : 0) + (f.name === 'exact' ? 2 : f.name === 'near' ? 1 : 0);

  for (const s of staff) {
    if (s.id === candidate.userId) continue;
    let name: NameMatch | null = null;
    let matchedName: string | null = null;
    for (const n of own) {
      for (const sk of s.skeletons) {
        const m = compareSkeletons(n.sk, sk);
        if (m && (name === null || (m === 'exact' && name === 'near'))) {
          name = m;
          matchedName = n.raw;
        }
      }
    }
    const avatar = settings.checkAvatars && candidate.avatar !== null && s.avatar !== null && candidate.avatar === s.avatar;
    if (!name && !avatar) continue;
    const severity: Severity = name === 'exact' || (name === 'near' && avatar) ? 'high' : 'medium';
    const finding: ImpersonationFinding = { staffId: s.id, staffLabel: s.label, severity, name, avatar, matchedName };
    if (!best || rank(finding) > rank(best)) best = finding;
  }
  return best;
}

/** Whether to rename or kick, from the finding and the settings. `none` still alerts. */
export function decideAction(finding: ImpersonationFinding, settings: Pick<ImpersonationSettings, 'action' | 'actOn'>): 'none' | 'rename' | 'kick' {
  if (settings.action === 'alert') return 'none';
  return finding.severity === 'high' || settings.actOn === 'any' ? settings.action : 'none';
}
