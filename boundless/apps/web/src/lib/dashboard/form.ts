/**
 * The shape of a module's settings, as plain data the browser can draw a form from, plus the pure helpers the form uses.
 * No zod here: this file is imported by client components. `schema.ts` builds the tree on the server.
 */
export type ChannelKind = 'text' | 'voice' | 'category' | 'any';

export type Node = { nullable?: boolean; optional?: boolean; def?: unknown } & (
  | { t: 'boolean' }
  | { t: 'number'; min?: number; max?: number; int?: boolean }
  | { t: 'text'; max?: number; multiline?: boolean }
  | { t: 'enum'; options: string[] }
  | { t: 'channel'; channels: ChannelKind }
  | { t: 'role' }
  | { t: 'id' }
  | { t: 'color' }
  | { t: 'schedule' }
  /** Filled in by the form itself and never shown (who made it, when, which message the bot posted). */
  | { t: 'auto'; auto: 'user' | 'time' | 'keep' }
  /** An item's own short id: generated for new items, shown because the publish commands ask for it. */
  | { t: 'key' }
  | { t: 'json' }
  | { t: 'object'; fields: Array<{ key: string; node: Node }> }
  | { t: 'list'; item: Node; max?: number }
  | { t: 'map'; keys: string[]; value: Node }
);

export interface Directory {
  channels: Array<{ id: string; name: string; type: number; parentId: string | null; position: number }>;
  roles: Array<{ id: string; name: string; color: number; position: number; managed: boolean }>;
}

/** Discord channel types each picker offers: text and announcement and forum, voice and stage, category. */
const TYPES: Record<Exclude<ChannelKind, 'any'>, number[]> = { text: [0, 5, 15], voice: [2, 13], category: [4] };

export function channelChoices(dir: Directory, kind: ChannelKind): Array<{ value: string; label: string }> {
  const parents = new Map(dir.channels.filter((c) => c.type === 4).map((c) => [c.id, c.name]));
  return dir.channels
    .filter((c) => (kind === 'any' ? c.type !== 4 : TYPES[kind].includes(c.type)))
    .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name))
    .map((c) => {
      const prefix = c.type === 4 ? '' : [2, 13].includes(c.type) ? '🔊 ' : '# ';
      const parent = c.parentId ? parents.get(c.parentId) : undefined;
      return { value: c.id, label: `${prefix}${c.name}${parent ? ` (${parent})` : ''}` };
    });
}

export const roleChoices = (dir: Directory): Array<{ value: string; label: string }> =>
  [...dir.roles].sort((a, b) => b.position - a.position).map((r) => ({ value: r.id, label: `@${r.name}` }));

const UNITS: Record<string, string> = { sec: 'seconds', min: 'minutes', mins: 'minutes', pct: '%', ms: 'ms' };
/** `roleIds` becomes "Roles", `cooldownSec` becomes "Cooldown (seconds)". */
export function label(key: string): string {
  const words = key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase().split(' ').filter(Boolean);
  const last = words[words.length - 1] ?? '';
  let unit = '';
  if (words.length > 1 && UNITS[last]) { unit = ` (${UNITS[last]})`; words.pop(); }
  else if (words.length > 1 && last === 'id') words.pop();
  else if (words.length > 1 && last === 'ids') { words.pop(); words[words.length - 1] += 's'; }
  const text = words.join(' ');
  return text.charAt(0).toUpperCase() + text.slice(1) + unit;
}

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
export function newKey(): string {
  const bytes = new Uint8Array(6);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
}

export interface NewItemContext { userId: string; now: number }

/** The value a brand new field or list item starts with. `undefined` means "leave the key out". */
export function blank(node: Node, ctx: NewItemContext): unknown {
  if (node.t === 'key') return newKey();
  if (node.t === 'auto') return node.auto === 'user' ? ctx.userId : node.auto === 'time' ? ctx.now : node.nullable ? null : undefined;
  if (node.def !== undefined && node.t !== 'object') return structuredClone(node.def);
  if (node.optional) return undefined;
  if (node.nullable) return null;
  switch (node.t) {
    case 'boolean': return false;
    case 'number': return node.min ?? 0;
    case 'enum': return node.options[0] ?? '';
    case 'schedule': return { kind: 'interval', everyMinutes: 60 };
    case 'list': return [];
    case 'map':
    case 'json': return {};
    case 'object': {
      const out: Record<string, unknown> = {};
      for (const f of node.fields) { const v = blank(f.node, ctx); if (v !== undefined) out[f.key] = v; }
      return out;
    }
    default: return '';
  }
}

export type Problem = 'required' | 'range' | 'tooLong' | 'tooMany';

/** Obvious mistakes, by dotted path, so Save can wait until they are fixed. The bot still validates everything. */
export function problems(node: Node, value: unknown, path = '', out: Record<string, Problem> = {}): Record<string, Problem> {
  if (node.t === 'auto' || node.t === 'key') return out;
  if (value === undefined) { if (!node.optional && node.def === undefined) out[path] = 'required'; return out; }
  if (value === null) { if (!node.nullable) out[path] = 'required'; return out; }
  switch (node.t) {
    case 'channel':
    case 'role':
    case 'id':
      if (typeof value !== 'string' || !/^\d{17,20}$/.test(value)) out[path] = 'required';
      break;
    case 'number':
      if (typeof value !== 'number' || !Number.isFinite(value) || (node.int && !Number.isInteger(value)) || (node.min !== undefined && value < node.min) || (node.max !== undefined && value > node.max)) out[path] = 'range';
      break;
    case 'text':
      if (node.max !== undefined && String(value).length > node.max) out[path] = 'tooLong';
      break;
    case 'list': {
      const list = Array.isArray(value) ? value : [];
      if (node.max !== undefined && list.length > node.max) out[path] = 'tooMany';
      list.forEach((v, i) => problems(node.item, v, `${path}.${i}`, out));
      break;
    }
    case 'object':
      for (const f of node.fields) problems(f.node, (value as Record<string, unknown>)[f.key], path ? `${path}.${f.key}` : f.key, out);
      break;
    case 'map':
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) problems(node.value, v, `${path}.${k}`, out);
      break;
  }
  return out;
}

/** Only the top-level keys that differ: the bot replaces each of them as a whole. */
export function changedKeys(original: Record<string, unknown>, draft: Record<string, unknown>): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(draft)) if (v !== undefined && JSON.stringify(v) !== JSON.stringify(original[k])) patch[k] = v;
  return patch;
}

/** A copy of `target` with `key` set, or removed when the value is `undefined`. */
export function withKey(target: unknown, key: string, value: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = { ...((target ?? {}) as Record<string, unknown>) };
  if (value === undefined) delete out[key];
  else out[key] = value;
  return out;
}
