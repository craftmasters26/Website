import { z } from 'zod';

/** What the bot says a server's settings are: `{ guildId, core, modules: { [id]: { enabled, config } } }`. Anything else is "unavailable". */
const Entry = z.object({ enabled: z.boolean(), config: z.record(z.string(), z.unknown()).default({}) });
const Shape = z.object({ core: z.record(z.string(), z.unknown()).default({}), modules: z.record(z.string(), Entry) });
export type GuildSettings = z.infer<typeof Shape>;

export function parseGuildSettings(raw: unknown): GuildSettings | null {
  const unwrapped = typeof raw === 'object' && raw !== null && 'config' in raw ? (raw as { config: unknown }).config : raw;
  const p = Shape.safeParse(unwrapped);
  return p.success ? p.data : null;
}

export const moduleEnabled = (s: GuildSettings, id: string): boolean => s.modules[id]?.enabled ?? false;
export const moduleConfig = (s: GuildSettings, id: string): Record<string, unknown> => s.modules[id]?.config ?? {};
