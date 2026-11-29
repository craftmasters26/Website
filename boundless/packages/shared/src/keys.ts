/**
 * Redis key naming convention: `bnd:{module}:{guildId}:{...parts}`.
 * Every temporary key MUST be written with a TTL (enforced by code review + helpers in @boundless/core).
 */
const SEGMENT = /^[^\s]+$/;

function seg(value: string | number, label: string): string {
  const s = String(value);
  if (!SEGMENT.test(s)) {
    throw new Error(`Invalid redis key ${label}: "${s}"`);
  }
  return s;
}

export function key(module: string, guildId: string, ...parts: Array<string | number>): string {
  const base = `bnd:${seg(module, 'module')}:${seg(guildId, 'guildId')}`;
  return parts.length === 0 ? base : `${base}:${parts.map((p) => seg(p, 'part')).join(':')}`;
}

/** Keys that are not tied to a guild: `bnd:{module}:{...parts}`. */
export function globalKey(module: string, ...parts: Array<string | number>): string {
  const base = `bnd:${seg(module, 'module')}`;
  return parts.length === 0 ? base : `${base}:${parts.map((p) => seg(p, 'part')).join(':')}`;
}
