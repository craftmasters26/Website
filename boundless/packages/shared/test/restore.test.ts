import { describe, expect, it } from 'vitest';
import {
  RESTORE_PERMISSION_BITS,
  RESTORE_LIMITS,
  addNote,
  channelBody,
  clampPermissions,
  emptyRestoreState,
  mapOverwrites,
  messageContent,
  parseRestoreState,
  planChannels,
  planRoleOrder,
  planRoles,
  rankRestoreCandidates,
  restoreTone,
  safeWebhookName,
} from '../src/restore';
import type { Snapshot, SnapshotChannel, SnapshotRole } from '../src/backup';

const G = '111111111111111111';
const id = (n: number): string => (200000000000000000n + BigInt(n)).toString();
const role = (n: number, name: string, position: number, over: Partial<SnapshotRole> = {}): SnapshotRole => ({ id: id(n), name, color: 0, hoist: false, position, permissions: '0', mentionable: false, managed: false, ...over });
const chan = (n: number, name: string, type: number, position: number, parentId: string | null = null, over: Partial<SnapshotChannel> = {}): SnapshotChannel => ({
  id: id(n), name, type, parentId, position, topic: null, nsfw: false, rateLimitPerUser: 0, bitrate: null, userLimit: null, overwrites: [], ...over,
});
const snap = (roles: SnapshotRole[], channels: SnapshotChannel[] = []): Snapshot => ({
  version: 1, guildId: G, takenAt: 1, roles: [role(0, '@everyone', 0, { id: G }), ...roles], channels, notes: [], messages: [],
  settings: { name: 'T', description: null, verificationLevel: 0, defaultMessageNotifications: 0, explicitContentFilter: 0, afkChannelId: null, afkTimeoutSec: 300, systemChannelId: null, rulesChannelId: null, publicUpdatesChannelId: null, preferredLocale: 'en-US' },
  assignments: { complete: true, members: {} },
});

describe('clampPermissions', () => {
  it('keeps everything for an administrator and masks the rest for anyone else', () => {
    expect(clampPermissions('8206', RESTORE_PERMISSION_BITS.Administrator)).toEqual({ permissions: '8206', reduced: false });
    expect(clampPermissions('8206', 6n)).toEqual({ permissions: '6', reduced: true });
    expect(clampPermissions('4', 4n)).toEqual({ permissions: '4', reduced: false });
  });
});

describe('planRoles', () => {
  it('creates deleted roles from the bottom up, skips @everyone and managed roles, and keeps roles that still exist', () => {
    const s = snap([role(1, 'Admin', 5), role(2, 'Mods', 3), role(3, 'Helpers', 2), role(4, 'BotRole', 4, { managed: true }), role(5, 'Kept', 1)]);
    const plan = planRoles(s, [{ id: G, name: '@everyone', position: 0, managed: false }, { id: id(4), name: 'BotRole', position: 1, managed: true }, { id: id(5), name: 'Kept', position: 2, managed: false }], {}, RESTORE_PERMISSION_BITS.Administrator);
    expect(plan.create.map((c) => c.role.name)).toEqual(['Helpers', 'Mods', 'Admin']);
    expect(plan.present).toEqual({ [id(5)]: id(5) });
  });

  it('uses the id map of an earlier attempt and adopts a same-name leftover instead of making a second one', () => {
    const s = snap([role(1, 'Mods', 3), role(2, 'Helpers', 2)]);
    const live = [{ id: id(90), name: 'Mods', position: 1, managed: false }, { id: id(91), name: 'Helpers', position: 2, managed: false }];
    const plan = planRoles(s, live, { [id(1)]: id(90) }, 0n);
    expect(plan.create).toHaveLength(0);
    expect(plan.present).toEqual({ [id(1)]: id(90), [id(2)]: id(91) });
    expect(plan.adopted).toEqual([id(2)]);
  });

  it('reduces permissions the bot does not hold', () => {
    const s = snap([role(1, 'Mods', 3, { permissions: '12' })]);
    const [item] = planRoles(s, [], {}, 4n).create;
    expect(item).toMatchObject({ permissions: '4', reduced: true });
  });
});

describe('planRoleOrder', () => {
  const s = snap([role(1, 'A', 4), role(2, 'B', 3), role(3, 'C', 2), role(4, 'D', 1)]);
  it('puts a restored role directly above the nearest lower role that exists', () => {
    // B (3) and C (2) were deleted and came back at the bottom; D (1) and A (4) kept their place.
    const live = [
      { id: id(3), name: 'C', position: 1, managed: false },
      { id: id(2), name: 'B', position: 2, managed: false },
      { id: id(4), name: 'D', position: 3, managed: false },
      { id: id(1), name: 'A', position: 4, managed: false },
    ];
    const liveOf = { [id(1)]: id(1), [id(2)]: id(2), [id(3)]: id(3), [id(4)]: id(4) };
    const { moves, unplaced } = planRoleOrder({ snapshot: s, live, liveOf, restored: [id(2), id(3)], botTopPosition: 10 });
    const final = new Map(live.map((r) => [r.id, r.position]));
    for (const m of moves) final.set(m.id, m.position);
    const order = [...final.entries()].sort((a, b) => a[1] - b[1]).map(([k]) => k);
    expect(order).toEqual([id(4), id(3), id(2), id(1)]);
    expect(unplaced).toBe(0);
  });

  it('does not try to place a role at or above the bot\'s own top role', () => {
    const live = [{ id: id(1), name: 'A', position: 1, managed: false }];
    const only = snap([role(1, 'A', 5)]);
    const res = planRoleOrder({ snapshot: only, live, liveOf: { [id(1)]: id(1) }, restored: [id(1)], botTopPosition: 1 });
    expect(res.moves).toEqual([]);
    expect(res.unplaced).toBe(1);
  });
});

describe('planChannels and overwrites', () => {
  const s = snap([], [chan(1, 'Info', 4, 0), chan(2, 'Staff', 4, 1), chan(3, 'rules', 0, 1, id(1)), chan(4, 'chat', 0, 0, id(2)), chan(5, 'lobby', 2, 0, id(1)), chan(6, 'loose', 0, 0)]);

  it('makes categories first, then channels grouped by category and position', () => {
    const plan = planChannels(s, [], {});
    expect(plan.create.map((c) => c.name)).toEqual(['Info', 'Staff', 'loose', 'lobby', 'rules', 'chat']);
  });

  it('keeps channels that exist, uses the id map, and adopts a leftover with the same type and name', () => {
    const live = [
      { id: id(1), name: 'Info', type: 4, parentId: null },
      { id: id(70), name: 'Staff', type: 4, parentId: null },
      { id: id(71), name: 'chat', type: 0, parentId: id(70) },
    ];
    const plan = planChannels(s, live, { [id(2)]: id(70) });
    expect(plan.present[id(1)]).toBe(id(1));
    expect(plan.present[id(2)]).toBe(id(70));
    expect(plan.present[id(4)]).toBe(id(71));
    expect(plan.adopted).toEqual([id(4)]);
    expect(plan.create.map((c) => c.name)).toEqual(['loose', 'lobby', 'rules']);
  });

  it('maps overwrites to the roles that exist now and drops the ones whose role is gone', () => {
    const ow = [
      { id: G, type: 0 as const, allow: '0', deny: '1024' },
      { id: id(1), type: 0 as const, allow: '1024', deny: '0' },
      { id: id(2), type: 0 as const, allow: '1', deny: '0' },
      { id: id(9), type: 1 as const, allow: '2', deny: '0' },
    ];
    const roleOf = (old: string): string | null => (old === id(1) ? id(50) : null);
    const kept = mapOverwrites(ow, G, roleOf);
    expect(kept.overwrites.map((o) => o.id)).toEqual([G, id(50), id(9)]);
    expect(kept.dropped).toBe(1);
    expect(mapOverwrites(ow, G, roleOf, false).overwrites.map((o) => o.id)).toEqual([G, id(50)]);
  });

  it('sends only the fields that fit the channel type, and a plainer body when degraded', () => {
    const voice = chan(7, 'v', 2, 0, null, { bitrate: 96000, userLimit: 5 });
    const text = chan(8, 't', 0, 0, null, { topic: 'hi', nsfw: true, rateLimitPerUser: 10 });
    const member = [{ id: id(9), type: 1 as const, allow: '1', deny: '0' }, { id: G, type: 0 as const, allow: '0', deny: '1' }];
    expect(channelBody(voice, id(1), [])).toMatchObject({ bitrate: 96000, user_limit: 5, parent_id: id(1) });
    expect(channelBody(text, null, [])).toMatchObject({ topic: 'hi', nsfw: true, rate_limit_per_user: 10 });
    expect(channelBody(text, null, [])).not.toHaveProperty('bitrate');
    const plain = channelBody(voice, null, member, { degraded: true });
    expect(plain).not.toHaveProperty('bitrate');
    expect(plain.permission_overwrites).toEqual([{ id: G, type: 0, allow: '0', deny: '1' }]);
    expect(channelBody(chan(1, 'c', 4, 0), id(5), [])).not.toHaveProperty('parent_id');
  });
});

describe('messages', () => {
  it('makes webhook names Discord accepts and message text that fits', () => {
    expect(safeWebhookName('Clyde fan')).not.toMatch(/clyde/i);
    expect(safeWebhookName('   ')).toBe('Unknown');
    expect(safeWebhookName('x'.repeat(200))).toHaveLength(RESTORE_LIMITS.webhookNameMax);
    const m = { id: id(1), authorId: id(2), authorName: 'A', authorAvatarUrl: null, content: ' hi ', attachments: ['https://cdn/x.png'], createdAt: 1 };
    expect(messageContent(m)).toBe('hi\nhttps://cdn/x.png');
    expect(messageContent({ ...m, content: '', attachments: [] })).toBeNull();
    expect(messageContent({ ...m, content: 'y'.repeat(3000), attachments: [] })).toHaveLength(RESTORE_LIMITS.messageMax);
  });
});

describe('rankRestoreCandidates', () => {
  const rows = [
    { id: 'old', kind: 'auto', createdAt: 1_000_000 },
    { id: 'mid', kind: 'manual', createdAt: 2_000_000 },
    { id: 'new', kind: 'auto', createdAt: 2_990_000 },
  ];
  it('prefers the newest, skips backups inside the safety margin before the detection, and an explicit id wins', () => {
    expect(rankRestoreCandidates(rows)).toEqual(['new', 'mid', 'old']);
    expect(rankRestoreCandidates(rows, { before: 3_000_000 })).toEqual(['mid', 'old']);
    expect(rankRestoreCandidates(rows, { backupId: 'old', before: 1 })).toEqual(['old']);
    expect(rankRestoreCandidates(rows, { backupId: 'nope' })).toEqual([]);
  });
});

describe('restore state', () => {
  it('reads back what it wrote, refuses damaged text, and judges the outcome', () => {
    const s = emptyRestoreState({ guildId: G, incidentId: 'i1', now: 5 });
    expect(parseRestoreState(JSON.stringify(s))).toEqual(s);
    expect(parseRestoreState('{"v":2}')).toBeNull();
    expect(parseRestoreState('not json')).toBeNull();
    expect(parseRestoreState(null)).toBeNull();
    expect(restoreTone(s)).toBe('running');
    s.phase = 'done';
    expect(restoreTone(s)).toBe('clean');
    addNote(s, { key: 'restore.note.reduced', vars: { count: 1 }, severity: 'info' });
    expect(restoreTone(s)).toBe('clean');
    addNote(s, { key: 'restore.note.orderFailed', severity: 'issue' });
    addNote(s, { key: 'restore.note.orderFailed', severity: 'issue' });
    expect(s.notes).toHaveLength(2);
    expect(restoreTone(s)).toBe('partial');
    s.phase = 'failed';
    expect(restoreTone(s)).toBe('failed');
  });
});
