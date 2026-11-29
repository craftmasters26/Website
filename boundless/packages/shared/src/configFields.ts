import type { z } from 'zod';

/**
 * Schema-driven editing for `/config` (Phase 10 item 2). Reads a module's zod object and lists the settings a menu can edit
 * (on/off, numbers, text, choices, channel and role ids), one level of nesting deep. Lists and tables are reported as `complex`:
 * they have their own commands. The service still validates every write, so this only decides what to OFFER.
 */
export type FieldKind = 'boolean' | 'number' | 'string' | 'enum' | 'channel' | 'role' | 'snowflake';

export interface ConfigField {
  /** One or two keys: `['preset']` or `['lockdown', 'pauseInvites']`. */
  path: string[];
  kind: FieldKind;
  nullable: boolean;
  options?: string[];
  min?: number;
  max?: number;
  int?: boolean;
  value: unknown;
}

type Def = { typeName?: string; innerType?: z.ZodTypeAny; schema?: z.ZodTypeAny; checks?: Array<Record<string, unknown>>; values?: string[]; shape?: () => Record<string, z.ZodTypeAny> };
const defOf = (s: z.ZodTypeAny): Def => (s as unknown as { _def: Def })._def;

function unwrap(schema: z.ZodTypeAny): { core: z.ZodTypeAny; nullable: boolean } {
  let cur = schema;
  let nullable = false;
  for (let i = 0; i < 12; i++) {
    const d = defOf(cur);
    if (d.typeName === 'ZodNullable') nullable = true;
    if ((d.typeName === 'ZodDefault' || d.typeName === 'ZodOptional' || d.typeName === 'ZodNullable') && d.innerType) cur = d.innerType;
    else if (d.typeName === 'ZodEffects' && d.schema) cur = d.schema;
    else break;
  }
  return { core: cur, nullable };
}

function kindOf(path: string[], core: z.ZodTypeAny, nullable: boolean, value: unknown): ConfigField | null {
  const d = defOf(core);
  const key = path[path.length - 1] ?? '';
  const base = { path, nullable, value };
  switch (d.typeName) {
    case 'ZodBoolean':
      return { ...base, kind: 'boolean' };
    case 'ZodEnum':
      return d.values ? { ...base, kind: 'enum', options: [...d.values] } : null;
    case 'ZodNumber': {
      const f: ConfigField = { ...base, kind: 'number' };
      for (const c of d.checks ?? []) {
        if (c.kind === 'min' && typeof c.value === 'number') f.min = c.value;
        if (c.kind === 'max' && typeof c.value === 'number') f.max = c.value;
        if (c.kind === 'int') f.int = true;
      }
      return f;
    }
    case 'ZodString': {
      const f: ConfigField = { ...base, kind: 'string' };
      for (const c of d.checks ?? []) {
        if (c.kind === 'min' && typeof c.value === 'number') f.min = c.value;
        if (c.kind === 'max' && typeof c.value === 'number') f.max = c.value;
        if (c.kind === 'regex' && c.regex instanceof RegExp && c.regex.source.includes('17,20')) f.kind = /channelid$/i.test(key) ? 'channel' : /roleid$/i.test(key) ? 'role' : 'snowflake';
      }
      return f;
    }
    default:
      return null;
  }
}

export function describeConfigFields(schema: z.AnyZodObject, current: Record<string, unknown>): { fields: ConfigField[]; complex: string[] } {
  const fields: ConfigField[] = [];
  const complex: string[] = [];
  const shape = (s: z.ZodTypeAny): Record<string, z.ZodTypeAny> | null => {
    const d = defOf(s);
    return d.typeName === 'ZodObject' && d.shape ? d.shape() : null;
  };
  for (const [key, child] of Object.entries(schema.shape as Record<string, z.ZodTypeAny>)) {
    const { core, nullable } = unwrap(child);
    const inner = shape(core);
    if (inner) {
      const cur = (current[key] ?? {}) as Record<string, unknown>;
      let any = false;
      for (const [k2, c2] of Object.entries(inner)) {
        const u2 = unwrap(c2);
        const f = kindOf([key, k2], u2.core, u2.nullable, cur[k2]);
        if (f) {
          fields.push(f);
          any = true;
        } else if (!complex.includes(key)) complex.push(key);
      }
      if (!any && !complex.includes(key)) complex.push(key);
      continue;
    }
    const f = kindOf([key], core, nullable, current[key]);
    if (f) fields.push(f);
    else complex.push(key);
  }
  return { fields, complex };
}

export const fieldName = (f: ConfigField): string => f.path.join('.');

/** The patch for ONE changed setting. A nested setting sends its whole parent object (the service merges shallowly). */
export function fieldPatch(current: Record<string, unknown>, field: ConfigField, value: unknown): Record<string, unknown> {
  const [a, b] = field.path;
  if (a === undefined) return {};
  if (b === undefined) return { [a]: value };
  return { [a]: { ...((current[a] ?? {}) as Record<string, unknown>), [b]: value } };
}

export type FieldParse = { ok: true; value: unknown } | { ok: false; reason: 'boolean' | 'number' | 'range' | 'snowflake' | 'length' | 'choice' | 'empty' };

const TRUE = new Set(['true', 'on', 'yes', 'y', '1']);
const FALSE = new Set(['false', 'off', 'no', 'n', '0']);

/** Turns what someone typed into a value for the field. Empty (or "none") clears a nullable field. The service validates again. */
export function parseFieldInput(field: ConfigField, raw: string): FieldParse {
  const text = raw.trim();
  if (text === '' || text.toLowerCase() === 'none') return field.nullable ? { ok: true, value: null } : { ok: false, reason: 'empty' };
  switch (field.kind) {
    case 'boolean': {
      const v = text.toLowerCase();
      return TRUE.has(v) ? { ok: true, value: true } : FALSE.has(v) ? { ok: true, value: false } : { ok: false, reason: 'boolean' };
    }
    case 'enum':
      return field.options?.includes(text) ? { ok: true, value: text } : { ok: false, reason: 'choice' };
    case 'number': {
      if (!/^-?\d+(\.\d+)?$/.test(text)) return { ok: false, reason: 'number' };
      const n = Number(text);
      if (field.int && !Number.isInteger(n)) return { ok: false, reason: 'number' };
      if ((field.min !== undefined && n < field.min) || (field.max !== undefined && n > field.max)) return { ok: false, reason: 'range' };
      return { ok: true, value: n };
    }
    case 'channel':
    case 'role':
    case 'snowflake': {
      const id = text.replace(/^<[@#&!]*(\d+)>$/, '$1');
      return /^\d{17,20}$/.test(id) ? { ok: true, value: id } : { ok: false, reason: 'snowflake' };
    }
    default:
      return (field.min !== undefined && text.length < field.min) || (field.max !== undefined && text.length > field.max) ? { ok: false, reason: 'length' } : { ok: true, value: text };
  }
}
