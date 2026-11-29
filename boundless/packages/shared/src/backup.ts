import { z } from 'zod';
import { snowflake } from './config';

/**
 * Backups (Phase 2 item 5). A snapshot is plain JSON describing the server's structure (roles, channels, permission
 * overwrites, settings, who had which role where feasible) and, only when the owner chose channels for it, the last few messages.
 * This file holds the format, the limits and the pure rules (what to prune, how to shrink an oversized snapshot, whether
 * anything changed). The restore engine (part 2D) reads snapshots through `parseSnapshot`, so the format is versioned.
 */
export const SNAPSHOT_VERSION = 1;
export const BACKUP_KINDS = ['auto', 'manual', 'pre-change'] as const;
export type BackupKind = (typeof BACKUP_KINDS)[number];

export const BACKUP_LIMITS = {
  /** Channels whose recent messages are kept. Messages are opt-in (privacy): the default is none. */
  maxMessageChannels: 10,
  maxMessagesPerChannel: 100,
  defaultMessagesPerChannel: 50,
  maxContentChars: 2000,
  maxAttachmentsPerMessage: 5,
  /** One snapshot never grows past this. Oversized snapshots are trimmed (messages first), see `fitSnapshot`. */
  maxPayloadBytes: 8 * 1024 * 1024,
  /** Role assignments are only recorded for guilds up to this many known members, to keep rows small. */
  maxAssignmentMembers: 20_000,
  minIntervalMin: 5,
  maxIntervalMin: 1440,
  defaultIntervalMin: 10,
  /** At most one pre-change snapshot per server in this time, so a burst of risky actions makes one backup, not fifty. */
  preChangeCooldownSec: 60,
  /** Automatic backups pause this long after an attack is detected, so damaged state never replaces the good snapshots. */
  freezeMinutes: 60,
} as const;

const permissionBits = z.string().regex(/^\d{1,20}$/, 'permission bits as a decimal string');

export const SnapshotOverwriteSchema = z.object({
  id: snowflake,
  /** 0 = role, 1 = member (Discord's overwrite types). */
  type: z.union([z.literal(0), z.literal(1)]),
  allow: permissionBits,
  deny: permissionBits,
});

export const SnapshotRoleSchema = z.object({
  id: snowflake,
  name: z.string().max(100),
  color: z.number().int().min(0),
  hoist: z.boolean(),
  position: z.number().int().min(0),
  permissions: permissionBits,
  mentionable: z.boolean(),
  /** Managed roles belong to a bot or integration and cannot be recreated by us. Restore skips them. */
  managed: z.boolean(),
});

export const SnapshotChannelSchema = z.object({
  id: snowflake,
  name: z.string().max(100),
  /** Discord channel type number (0 text, 2 voice, 4 category, 5 announcement, 13 stage, 15 forum, ...). */
  type: z.number().int().min(0),
  parentId: snowflake.nullable(),
  position: z.number().int().min(0),
  topic: z.string().max(4096).nullable(),
  nsfw: z.boolean(),
  rateLimitPerUser: z.number().int().min(0),
  bitrate: z.number().int().nullable(),
  userLimit: z.number().int().nullable(),
  overwrites: z.array(SnapshotOverwriteSchema),
});

export const SnapshotSettingsSchema = z.object({
  name: z.string().max(100),
  description: z.string().nullable(),
  verificationLevel: z.number().int().min(0),
  defaultMessageNotifications: z.number().int().min(0),
  explicitContentFilter: z.number().int().min(0),
  afkChannelId: snowflake.nullable(),
  afkTimeoutSec: z.number().int().min(0),
  systemChannelId: snowflake.nullable(),
  rulesChannelId: snowflake.nullable(),
  publicUpdatesChannelId: snowflake.nullable(),
  preferredLocale: z.string().max(16),
});

export const SnapshotMessageSchema = z.object({
  id: snowflake,
  authorId: snowflake,
  authorName: z.string().max(100),
  authorAvatarUrl: z.string().max(300).nullable(),
  content: z.string().max(BACKUP_LIMITS.maxContentChars),
  attachments: z.array(z.string().max(500)).max(BACKUP_LIMITS.maxAttachmentsPerMessage),
  createdAt: z.number().int().min(0),
});

export const SnapshotSchema = z.object({
  version: z.literal(SNAPSHOT_VERSION),
  guildId: snowflake,
  takenAt: z.number().int().min(0),
  settings: SnapshotSettingsSchema,
  roles: z.array(SnapshotRoleSchema),
  channels: z.array(SnapshotChannelSchema),
  /** userId -> role ids (never @everyone, never managed roles). `complete` is false when only part of the members was known. */
  assignments: z.object({ complete: z.boolean(), members: z.record(z.array(snowflake)) }),
  messages: z.array(z.object({ channelId: snowflake, messages: z.array(SnapshotMessageSchema) })),
  /** What was left out and why, in plain words for the owner (e.g. `messages:trimmed`). */
  notes: z.array(z.string().max(200)).default([]),
});
export type Snapshot = z.infer<typeof SnapshotSchema>;
export type SnapshotRole = z.infer<typeof SnapshotRoleSchema>;
export type SnapshotChannel = z.infer<typeof SnapshotChannelSchema>;
export type SnapshotMessage = z.infer<typeof SnapshotMessageSchema>;

export type ParseSnapshotResult = { ok: true; snapshot: Snapshot } | { ok: false; error: string };

/** Reads a stored payload. Never throws: a damaged or future-version payload is reported, not guessed at. */
export function parseSnapshot(raw: unknown): ParseSnapshotResult {
  const parsed = SnapshotSchema.safeParse(raw);
  if (parsed.success) return { ok: true, snapshot: parsed.data };
  const first = parsed.error.issues[0];
  return { ok: false, error: first ? `${first.path.join('.') || 'snapshot'}: ${first.message}` : 'invalid snapshot' };
}

/** Stable JSON: object keys sorted, so equal content always gives equal text. */
export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    return `{${Object.keys(obj)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/** cyrb53: a fast 53-bit string hash. Used only to notice "nothing changed", never for security. */
function cyrb53(str: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** Hash of the structure only (settings, roles, channels, assignments). Time and messages are left out on purpose. */
export function structureHash(s: Snapshot): string {
  return cyrb53(stableStringify({ settings: s.settings, roles: s.roles, channels: s.channels, assignments: s.assignments }));
}

export function snapshotBytes(s: Snapshot): number {
  return new TextEncoder().encode(JSON.stringify(s)).length;
}

export type FitResult = { ok: true; snapshot: Snapshot; bytes: number } | { ok: false; bytes: number };

/**
 * Makes a snapshot fit `maxBytes`. Order of sacrifice: halve the messages (newest kept) until they are gone, then drop the
 * role assignments. Structure (roles, channels, settings) is never cut: without it a backup is useless, so that case fails.
 */
export function fitSnapshot(input: Snapshot, maxBytes: number = BACKUP_LIMITS.maxPayloadBytes): FitResult {
  let snap: Snapshot = { ...input, notes: [...input.notes] };
  let bytes = snapshotBytes(snap);
  let trimmed = false;
  while (bytes > maxBytes && snap.messages.some((c) => c.messages.length > 0)) {
    snap = { ...snap, messages: snap.messages.map((c) => ({ ...c, messages: c.messages.slice(Math.floor(c.messages.length / 2)) })) };
    trimmed = true;
    bytes = snapshotBytes(snap);
  }
  if (trimmed) snap.notes.push('messages:trimmed to fit the size limit');
  if (bytes > maxBytes && Object.keys(snap.assignments.members).length > 0) {
    snap = { ...snap, assignments: { complete: false, members: {} }, notes: [...snap.notes, 'assignments:dropped to fit the size limit'] };
    bytes = snapshotBytes(snap);
  }
  return bytes > maxBytes ? { ok: false, bytes } : { ok: true, snapshot: snap, bytes };
}

export interface SnapshotSummary {
  roles: number;
  channels: number;
  categories: number;
  members: number;
  messages: number;
  assignmentsComplete: boolean;
}

export function summarizeSnapshot(s: Snapshot): SnapshotSummary {
  return {
    roles: s.roles.filter((r) => r.id !== s.guildId).length,
    channels: s.channels.filter((c) => c.type !== 4).length,
    categories: s.channels.filter((c) => c.type === 4).length,
    members: Object.keys(s.assignments.members).length,
    messages: s.messages.reduce((n, c) => n + c.messages.length, 0),
    assignmentsComplete: s.assignments.complete,
  };
}

export interface PrunableBackup {
  id: string;
  kind: BackupKind;
  createdAt: number;
}

const PRUNE_ORDER: Record<BackupKind, number> = { auto: 0, 'pre-change': 1, manual: 2 };

/**
 * Which backups to delete so that at most `keep` remain. The newest backup is never deleted. Automatic ones go first (oldest first),
 * then pre-change ones, and a manual backup only when nothing else is left, so a backup someone made on purpose outlives the
 * ten-minute ones.
 */
export function chooseBackupsToPrune(all: readonly PrunableBackup[], keep: number): string[] {
  const excess = all.length - Math.max(1, keep);
  if (excess <= 0) return [];
  const newest = [...all].sort((a, b) => b.createdAt - a.createdAt)[0]?.id;
  return all
    .filter((b) => b.id !== newest)
    .sort((a, b) => PRUNE_ORDER[a.kind] - PRUNE_ORDER[b.kind] || a.createdAt - b.createdAt)
    .slice(0, excess)
    .map((b) => b.id);
}
