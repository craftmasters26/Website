import type { Snapshot, SnapshotChannel, SnapshotMessage, SnapshotRole } from './backup';
import type { MessageKey } from './i18n/en';

/**
 * Restore planning (Phase 2 item 6). Everything in this file is pure: it decides WHAT to rebuild and in WHICH order from a
 * snapshot and the server as it is now, and never talks to Discord. The job that carries the plan out is in `apps/workers`.
 *
 * Principles:
 *  - A restore only brings back what is missing. It never deletes and never edits something that is still there.
 *  - It is safe to run twice and safe to resume: things that exist (by id, by the id map of an earlier attempt, or by an
 *    unmistakable name match) are kept, not made again.
 *  - Things we cannot rebuild (bot-managed roles, @everyone) are skipped on purpose and are not counted as failures.
 */
export const RESTORE_LIMITS = {
  /** Role assignments restored per job. Discord allows about one add-role call per second per server, so this bounds the job to roughly half an hour. */
  maxAssignmentCalls: 2000,
  /** The snapshot of a backup taken this close before the detection is skipped: damage may already have started. */
  detectionMarginMs: 60_000,
  /** The server lock is renewed on every step, so a crashed job frees the server after this long. */
  lockSeconds: 120,
  /** How long a job's progress is kept. A restore that is retried for days is not a restore anyone is waiting for. */
  stateTtlSec: 3 * 86_400,
  webhookName: 'Boundless restore',
  webhookNameMax: 80,
  messageMax: 2000,
} as const;

export const RESTORE_PERMISSION_BITS = {
  Administrator: 1n << 3n,
  ManageChannels: 1n << 4n,
  ManageRoles: 1n << 28n,
  ManageWebhooks: 1n << 29n,
} as const;

const TEXT_TYPES = new Set([0, 5]);
const CATEGORY = 4;

export interface LiveRole {
  id: string;
  name: string;
  position: number;
  managed: boolean;
}
export interface LiveChannel {
  id: string;
  name: string;
  type: number;
  parentId: string | null;
}

const big = (bits: string): bigint => {
  try {
    return BigInt(bits);
  } catch {
    return 0n;
  }
};

/** Does this permission set include `flag`? Administrator counts as everything. */
export function holdsPermission(have: bigint, flag: bigint): boolean {
  return (have & RESTORE_PERMISSION_BITS.Administrator) !== 0n || (have & flag) === flag;
}

/**
 * Discord refuses to create a role with permissions its creator does not hold. A restored role gets only the bits the bot has
 * (everything when the bot is an administrator); `reduced` tells the owner it came back with less than before.
 */
export function clampPermissions(bits: string, botPermissions: bigint): { permissions: string; reduced: boolean } {
  const want = big(bits);
  if ((botPermissions & RESTORE_PERMISSION_BITS.Administrator) !== 0n) return { permissions: want.toString(), reduced: false };
  const got = want & botPermissions;
  return { permissions: got.toString(), reduced: got !== want };
}

// ------------------------------------------------------------------ roles

export interface RolePlan {
  /** Roles to create, bottom of the list first (original order). */
  create: Array<{ role: SnapshotRole; permissions: string; reduced: boolean }>;
  /** Snapshot role id -> id of the role that already exists for it (same id, an earlier attempt, or a name match). */
  present: Record<string, string>;
  /** Of `present`, the ones found by name only (adopted): they count as restored by this job. */
  adopted: string[];
}

export function planRoles(snapshot: Snapshot, live: readonly LiveRole[], idMap: Readonly<Record<string, string>>, botPermissions: bigint): RolePlan {
  const wanted = snapshot.roles.filter((r) => r.id !== snapshot.guildId && !r.managed).sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
  const liveIds = new Set(live.map((r) => r.id));
  const snapshotIds = new Set(snapshot.roles.map((r) => r.id));
  const present: Record<string, string> = {};
  const adopted: string[] = [];
  const used = new Set<string>();

  // Pass 1: exact matches (the role is still there, or an earlier attempt made it).
  const rest: SnapshotRole[] = [];
  for (const r of wanted) {
    const mapped = idMap[r.id];
    if (liveIds.has(r.id)) (present[r.id] = r.id), used.add(r.id);
    else if (mapped && liveIds.has(mapped)) (present[r.id] = mapped), used.add(mapped);
    else rest.push(r);
  }
  // Pass 2: a live role with the same name that belongs to no snapshot role is the half-finished work of a crashed attempt.
  const candidates = live.filter((l) => !l.managed && !snapshotIds.has(l.id) && !used.has(l.id));
  const create: RolePlan['create'] = [];
  for (const r of rest) {
    const idx = candidates.findIndex((c) => c.name === r.name);
    if (idx >= 0) {
      const [hit] = candidates.splice(idx, 1);
      if (hit) {
        present[r.id] = hit.id;
        adopted.push(r.id);
        continue;
      }
    }
    create.push({ role: r, ...clampPermissions(r.permissions, botPermissions) });
  }
  return { create, present, adopted };
}

/**
 * Where restored roles go in the list. Each restored role is placed directly above the nearest lower role of the snapshot that
 * exists now, so the relative order of the old list comes back even though positions have shifted. Roles the bot cannot move
 * (at or above its own top role) are left alone and counted in `unplaced`.
 */
export function planRoleOrder(args: {
  snapshot: Snapshot;
  live: readonly LiveRole[];
  /** Snapshot role id -> live role id, for every role that exists now. */
  liveOf: Readonly<Record<string, string>>;
  /** Live ids of the roles this job brought back. */
  restored: readonly string[];
  botTopPosition: number;
}): { moves: Array<{ id: string; position: number }>; unplaced: number } {
  const { snapshot, live, liveOf, restored, botTopPosition } = args;
  const restoredSet = new Set(restored);
  const liveById = new Map<string, LiveRole>(live.map((r): [string, LiveRole] => [r.id, r]));
  const order = live
    .filter((r) => r.id !== snapshot.guildId && !restoredSet.has(r.id))
    .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
    .map((r) => r.id);
  const snapshotByLive = new Map<string, SnapshotRole>();
  for (const r of snapshot.roles) {
    const liveId = liveOf[r.id];
    if (liveId) snapshotByLive.set(liveId, r);
  }
  const toPlace = [...restoredSet].map((id) => snapshotByLive.get(id)).filter((r): r is SnapshotRole => r !== undefined).sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));

  for (const role of toPlace) {
    const liveId = liveOf[role.id];
    if (!liveId) continue;
    let anchor = -1;
    let anchorPos = -1;
    for (const other of snapshot.roles) {
      if (other.id === role.id || other.id === snapshot.guildId || other.position >= role.position || other.position < anchorPos) continue;
      const otherLive = liveOf[other.id];
      const at = otherLive ? order.indexOf(otherLive) : -1;
      if (at >= 0) (anchor = at), (anchorPos = other.position);
    }
    order.splice(anchor + 1, 0, liveId);
  }

  const moves: Array<{ id: string; position: number }> = [];
  let unplaced = 0;
  order.forEach((id, index) => {
    const position = index + 1; // @everyone is 0
    const current = liveById.get(id);
    const movable = (current?.position ?? 0) < botTopPosition && !current?.managed;
    if (restoredSet.has(id)) {
      if (position >= botTopPosition) unplaced++;
      else if (current === undefined || current.position !== position) moves.push({ id, position });
    } else if (movable && current && current.position !== position && position < botTopPosition) {
      moves.push({ id, position });
    }
  });
  return { moves, unplaced };
}

// ------------------------------------------------------------------ channels

export interface ChannelPlan {
  /** Categories first, then the other channels grouped by category and position. */
  create: SnapshotChannel[];
  present: Record<string, string>;
  adopted: string[];
}

export function planChannels(snapshot: Snapshot, live: readonly LiveChannel[], idMap: Readonly<Record<string, string>>): ChannelPlan {
  const liveIds = new Set(live.map((c) => c.id));
  const snapshotIds = new Set(snapshot.channels.map((c) => c.id));
  const present: Record<string, string> = {};
  const adopted: string[] = [];
  const used = new Set<string>();
  const positionOf = new Map<string, number>(snapshot.channels.map((c): [string, number] => [c.id, c.position]));

  const sortKey = (c: SnapshotChannel): [number, number, number, string] => [
    c.type === CATEGORY ? 0 : 1,
    c.type === CATEGORY ? 0 : c.parentId ? (positionOf.get(c.parentId) ?? 0) : -1,
    c.position,
    c.id,
  ];
  const ordered = [...snapshot.channels].sort((a, b) => {
    const ka = sortKey(a);
    const kb = sortKey(b);
    return ka[0] - kb[0] || ka[1] - kb[1] || ka[2] - kb[2] || ka[3].localeCompare(kb[3]);
  });

  const rest: SnapshotChannel[] = [];
  for (const c of ordered) {
    const mapped = idMap[c.id];
    if (liveIds.has(c.id)) (present[c.id] = c.id), used.add(c.id);
    else if (mapped && liveIds.has(mapped)) (present[c.id] = mapped), used.add(mapped);
    else rest.push(c);
  }
  const candidates = live.filter((l) => !snapshotIds.has(l.id) && !used.has(l.id));
  const create: SnapshotChannel[] = [];
  for (const c of rest) {
    const parent = c.parentId ? present[c.parentId] : undefined;
    const idx = candidates.findIndex((l) => l.type === c.type && l.name === c.name && (parent === undefined || l.parentId === parent));
    if (idx >= 0) {
      const [hit] = candidates.splice(idx, 1);
      if (hit) {
        present[c.id] = hit.id;
        adopted.push(c.id);
        continue;
      }
    }
    create.push(c);
  }
  return { create, present, adopted };
}

export interface MappedOverwrites {
  overwrites: Array<{ id: string; type: 0 | 1; allow: string; deny: string }>;
  /** Overwrites left out because their role is gone for good (a bot role we cannot recreate, or one that failed to come back). */
  dropped: number;
}

/**
 * Rewrites the permission overwrites of a restored channel to the ids that exist now. @everyone keeps its id (the server id),
 * recreated roles use their new id, and an overwrite for a role that no longer exists is dropped.
 */
export function mapOverwrites(overwrites: SnapshotChannel['overwrites'], guildId: string, roleOf: (oldId: string) => string | null, includeMembers = true): MappedOverwrites {
  const out: MappedOverwrites['overwrites'] = [];
  let dropped = 0;
  for (const o of overwrites) {
    if (o.type === 1) {
      if (includeMembers) out.push({ ...o });
      else dropped++;
      continue;
    }
    const id = o.id === guildId ? guildId : roleOf(o.id);
    if (id) out.push({ ...o, id });
    else dropped++;
  }
  return { overwrites: out, dropped };
}

export type ChannelBody = {
  name: string;
  type: number;
  topic?: string;
  nsfw?: boolean;
  rate_limit_per_user?: number;
  bitrate?: number;
  user_limit?: number;
  parent_id?: string;
  position: number;
  permission_overwrites: MappedOverwrites['overwrites'];
};

/** The create-channel body for one snapshot channel. Only fields that make sense for the channel type are sent. */
export function channelBody(c: SnapshotChannel, parentId: string | null, overwrites: MappedOverwrites['overwrites'], opts: { degraded?: boolean } = {}): ChannelBody {
  const body: ChannelBody = { name: c.name, type: c.type, position: c.position, permission_overwrites: overwrites };
  const texty = TEXT_TYPES.has(c.type) || c.type === 15 || c.type === 16;
  const voicey = c.type === 2 || c.type === 13;
  if (texty) {
    if (c.topic) body.topic = c.topic;
    body.nsfw = c.nsfw;
    body.rate_limit_per_user = c.rateLimitPerUser;
  }
  if (voicey && !opts.degraded) {
    if (c.bitrate) body.bitrate = c.bitrate;
    if (c.type === 2 && c.userLimit) body.user_limit = c.userLimit;
  }
  if (c.type !== CATEGORY && parentId) body.parent_id = parentId;
  if (opts.degraded) body.permission_overwrites = overwrites.filter((o) => o.type === 0);
  return body;
}

// ------------------------------------------------------------------ messages

/** Webhook display names may not contain "clyde" or "discord" and must be 1 to 80 characters. */
export function safeWebhookName(name: string): string {
  const cleaned = name
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/clyde|discord/gi, (m) => m.split('').join('\u200b'))
    .trim()
    .slice(0, RESTORE_LIMITS.webhookNameMax);
  return cleaned.length > 0 ? cleaned : 'Unknown';
}

/** Message text plus attachment links, cut to Discord's limit. Returns null when there is nothing to post. */
export function messageContent(m: SnapshotMessage): string | null {
  const parts = [m.content.trim(), ...m.attachments].filter((p) => p.length > 0);
  if (parts.length === 0) return null;
  return parts.join('\n').slice(0, RESTORE_LIMITS.messageMax);
}

// ------------------------------------------------------------------ which backup

export interface BackupCandidate {
  id: string;
  kind: string;
  createdAt: number;
}

/**
 * Backup ids to try, best first. An explicit `backupId` is the only candidate. Otherwise: newest first, and when `before` is
 * given (an attack was detected at that time) only backups taken at least `detectionMarginMs` earlier, because a backup taken
 * while the attack was starting must never be what we restore from.
 */
export function rankRestoreCandidates(rows: readonly BackupCandidate[], opts: { backupId?: string; before?: number } = {}): string[] {
  if (opts.backupId) return rows.some((r) => r.id === opts.backupId) ? [opts.backupId] : [];
  const cutoff = opts.before === undefined ? Number.POSITIVE_INFINITY : opts.before - RESTORE_LIMITS.detectionMarginMs;
  return rows
    .filter((r) => r.createdAt <= cutoff)
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((r) => r.id);
}

// ------------------------------------------------------------------ job state

export type RestorePhase = 'roles' | 'order' | 'channels' | 'assignments' | 'messages' | 'done' | 'failed';
export const RESTORE_PHASES = ['roles', 'order', 'channels', 'assignments', 'messages'] as const;
export type CountedPhase = 'roles' | 'channels' | 'assignments' | 'messages';

export type PhaseCounts = {
  restored: number;
  present: number;
  failed: number;
};

export interface RestoreNote {
  key: MessageKey;
  vars?: Record<string, string | number>;
  /** An issue makes the restore "not clean" (the owner has something to look at); info is just good to know. */
  severity: 'info' | 'issue';
}

export interface RestoreState {
  v: 1;
  guildId: string;
  incidentId: string;
  phase: RestorePhase;
  startedAt: number;
  finishedAt: number | null;
  backupId: string | null;
  backupTakenAt: number | null;
  backupKind: string | null;
  idMap: { roles: Record<string, string>; channels: Record<string, string> };
  /** Live ids of what this job brought back (created or adopted). Messages and role assignments only go to these. */
  roleRestored: string[];
  channelRestored: string[];
  counts: Record<CountedPhase, PhaseCounts>;
  /** Channels that had to come back without bitrate or member overwrites because Discord refused them. */
  degraded: number;
  assignCursor: number;
  messageCursor: Record<string, number>;
  /** channel id -> webhook id we created and have not deleted yet (cleaned up on resume). Tokens are never stored. */
  webhooks: Record<string, string>;
  progress: { channelId: string; messageId: string } | null;
  notes: RestoreNote[];
  failure: { key: MessageKey; vars?: Record<string, string | number> } | null;
}

export function emptyRestoreState(args: { guildId: string; incidentId: string; now: number }): RestoreState {
  const zero = (): PhaseCounts => ({ restored: 0, present: 0, failed: 0 });
  return {
    v: 1,
    guildId: args.guildId,
    incidentId: args.incidentId,
    phase: 'roles',
    startedAt: args.now,
    finishedAt: null,
    backupId: null,
    backupTakenAt: null,
    backupKind: null,
    idMap: { roles: {}, channels: {} },
    roleRestored: [],
    channelRestored: [],
    counts: { roles: zero(), channels: zero(), assignments: zero(), messages: zero() },
    degraded: 0,
    assignCursor: 0,
    messageCursor: {},
    webhooks: {},
    progress: null,
    notes: [],
    failure: null,
  };
}

/** Reads stored state. A missing, damaged or foreign value gives null (the job then starts fresh), never an exception. */
export function parseRestoreState(raw: string | null): RestoreState | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<RestoreState>;
    if (v && v.v === 1 && typeof v.guildId === 'string' && typeof v.incidentId === 'string' && typeof v.phase === 'string' && v.idMap && v.counts) return v as RestoreState;
  } catch {
    // fall through
  }
  return null;
}

export type RestoreTone = 'running' | 'clean' | 'partial' | 'failed';

export function restoreTone(s: RestoreState): RestoreTone {
  if (s.phase === 'failed') return 'failed';
  if (s.phase !== 'done') return 'running';
  const failed = Object.values(s.counts).some((c) => c.failed > 0);
  return failed || s.notes.some((n) => n.severity === 'issue') ? 'partial' : 'clean';
}

/** Adds a note once (same key and same vars). */
export function addNote(s: RestoreState, note: RestoreNote): void {
  const same = (n: RestoreNote): boolean => n.key === note.key && JSON.stringify(n.vars ?? {}) === JSON.stringify(note.vars ?? {});
  if (!s.notes.some(same)) s.notes.push(note);
}
