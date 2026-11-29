import { describe, expect, it } from 'vitest';
import {
  BackupsConfigSchema,
  SNAPSHOT_VERSION,
  chooseBackupsToPrune,
  fitSnapshot,
  parseSnapshot,
  snapshotBytes,
  structureHash,
  summarizeSnapshot,
  type Snapshot,
} from '../src';

import { G, id, makeSnapshot } from './backupFixtures';

const msg = (n: number, text = 'hello') => ({ id: id(n), authorId: id(99), authorName: 'A', authorAvatarUrl: null, content: text, attachments: [], createdAt: n });

describe('snapshot format', () => {
  it('accepts a valid snapshot and rejects a wrong version or a bad id', () => {
    expect(parseSnapshot(makeSnapshot()).ok).toBe(true);
    expect(parseSnapshot({ ...makeSnapshot(), version: 2 }).ok).toBe(false);
    const bad = makeSnapshot();
    bad.roles[1]!.id = 'nope';
    expect(parseSnapshot(bad).ok).toBe(false);
    expect(parseSnapshot(null).ok).toBe(false);
  });

  it('hash ignores time and messages and key order, but sees a real change', () => {
    const a = makeSnapshot();
    const b = makeSnapshot({ takenAt: 9_999, messages: [{ channelId: id(11), messages: [msg(1)] }] });
    expect(structureHash(a)).toBe(structureHash(b));
    const c = makeSnapshot();
    c.channels[1]!.name = 'renamed';
    expect(structureHash(a)).not.toBe(structureHash(c));
    const d = makeSnapshot();
    d.roles[1] = Object.fromEntries(Object.entries(d.roles[1]!).reverse()) as Snapshot['roles'][number];
    expect(structureHash(a)).toBe(structureHash(d));
  });

  it('summarizes counts without counting @everyone or categories as channels', () => {
    const s = summarizeSnapshot(makeSnapshot({ messages: [{ channelId: id(11), messages: [msg(1), msg(2)] }] }));
    expect(s).toEqual({ roles: 1, channels: 1, categories: 1, members: 1, messages: 2, assignmentsComplete: true });
  });
});

describe('fitSnapshot', () => {
  it('leaves a small snapshot alone', () => {
    const s = makeSnapshot();
    const r = fitSnapshot(s, 1_000_000);
    expect(r.ok && r.snapshot.notes.length).toBe(0);
  });

  it('trims messages (newest kept) before anything else', () => {
    const many = Array.from({ length: 40 }, (_, i) => msg(i + 1, 'x'.repeat(200)));
    const s = makeSnapshot({ messages: [{ channelId: id(11), messages: many }] });
    const limit = snapshotBytes(makeSnapshot()) + 4_000;
    const r = fitSnapshot(s, limit);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const kept = r.snapshot.messages[0]?.messages ?? [];
    expect(kept.length).toBeLessThan(40);
    expect(kept[kept.length - 1]!.id).toBe(id(40));
    expect(r.snapshot.notes.some((n) => n.startsWith('messages:trimmed'))).toBe(true);
    expect(r.bytes <= limit).toBe(true);
  });

  it('fails instead of cutting structure', () => {
    expect(fitSnapshot(makeSnapshot(), 50).ok).toBe(false);
  });
});

describe('retention', () => {
  const b = (idn: string, kind: 'auto' | 'manual' | 'pre-change', t: number) => ({ id: idn, kind, createdAt: t });
  it('does nothing under the limit', () => {
    expect(chooseBackupsToPrune([b('a', 'auto', 1), b('b', 'auto', 2)], 3)).toEqual([]);
  });
  it('removes automatic backups first, oldest first, and keeps the newest', () => {
    const all = [b('m1', 'manual', 1), b('a1', 'auto', 2), b('a2', 'auto', 3), b('p1', 'pre-change', 4), b('a3', 'auto', 5)];
    expect(chooseBackupsToPrune(all, 3)).toEqual(['a1', 'a2']);
    expect(chooseBackupsToPrune(all, 1).includes('a3')).toBe(false);
    expect(chooseBackupsToPrune(all, 1)).toHaveLength(4);
  });
  it('removes manual ones only when nothing else is left', () => {
    const all = [b('m1', 'manual', 1), b('m2', 'manual', 2), b('a1', 'auto', 3)];
    expect(chooseBackupsToPrune(all, 2)).toEqual(['m1']);
  });
});

describe('backups settings', () => {
  it('defaults: messages are opt-in, 10-minute interval', () => {
    const c = BackupsConfigSchema.parse({});
    expect(c.messageChannels).toEqual([]);
    expect(c.intervalMin).toBe(10);
    expect(c.auto).toBe(true);
  });
  it('rejects an interval below the minimum and too many message channels', () => {
    expect(BackupsConfigSchema.safeParse({ intervalMin: 1 }).success).toBe(false);
    expect(BackupsConfigSchema.safeParse({ messageChannels: Array.from({ length: 11 }, (_, i) => id(i)) }).success).toBe(false);
  });
});
