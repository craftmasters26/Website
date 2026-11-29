import { SNAPSHOT_VERSION, type Snapshot } from '../src';

export const G = '111111111111111111';
export const id = (n: number): string => (200000000000000000n + BigInt(n)).toString();

export function makeSnapshot(over: Partial<Snapshot> = {}): Snapshot {
  return {
    version: SNAPSHOT_VERSION,
    guildId: G,
    takenAt: 1_000,
    settings: {
      name: 'Test',
      description: null,
      verificationLevel: 1,
      defaultMessageNotifications: 0,
      explicitContentFilter: 0,
      afkChannelId: null,
      afkTimeoutSec: 300,
      systemChannelId: null,
      rulesChannelId: null,
      publicUpdatesChannelId: null,
      preferredLocale: 'en-US',
    },
    roles: [
      { id: G, name: '@everyone', color: 0, hoist: false, position: 0, permissions: '1024', mentionable: false, managed: false },
      { id: id(1), name: 'Mods', color: 255, hoist: true, position: 2, permissions: '8192', mentionable: false, managed: false },
    ],
    channels: [
      { id: id(10), name: 'Info', type: 4, parentId: null, position: 0, topic: null, nsfw: false, rateLimitPerUser: 0, bitrate: null, userLimit: null, overwrites: [] },
      { id: id(11), name: 'general', type: 0, parentId: id(10), position: 1, topic: 'hi', nsfw: false, rateLimitPerUser: 0, bitrate: null, userLimit: null, overwrites: [{ id: id(1), type: 0, allow: '1024', deny: '0' }] },
    ],
    assignments: { complete: true, members: { [id(50)]: [id(1)] } },
    messages: [],
    notes: [],
    ...over,
  };
}

