import { CoreConfigSchema, NUKE_ACTIONS, LOG_CATEGORIES, moduleSchemas, registerModuleSchemas } from '@boundless/shared';
import type { ChannelKind, Node } from './form';

/** Server side: turns a module's zod schema into the tree the form draws. */

type Def = {
  typeName?: string; innerType?: unknown; schema?: unknown; checks?: Array<{ kind: string; value?: number; regex?: RegExp }>; values?: string[];
  shape?: () => Record<string, unknown>; type?: unknown; maxLength?: { value: number } | null; keyType?: unknown; valueType?: unknown;
  defaultValue?: () => unknown; unknownKeys?: string;
};
const defOf = (s: unknown): Def => (s as { _def: Def })._def;

/** The AutoMod rules the bot ships (apps/bot/src/automod/rules). */
export const AUTOMOD_RULES = ['spam_flood', 'duplicate_messages', 'coordinated_spam', 'mass_mentions', 'everyone_abuse', 'invites', 'links', 'phishing', 'scam_text', 'bad_words', 'caps', 'emoji_spam', 'zalgo', 'nsfw_images', 'webhook_abuse'];

interface Where { module: string; key: string; parent: string }

function channelKind({ module, key, parent }: Where): ChannelKind {
  if (key === 'categoryId' || key === 'parentId') return 'category';
  if (module === 'tempchannels' && key === 'channelId') return 'voice';
  if ((module === 'statscounters' || module === 'socialcounters') && parent === 'counters') return 'any';
  if (/^(ignored|exempt|whitelist)/i.test(key)) return 'any';
  return 'text';
}

function idNode(where: Where): Node {
  const { key } = where;
  if (key === 'createdBy') return { t: 'auto', auto: 'user' };
  if (/messageId$/i.test(key)) return { t: 'auto', auto: 'keep' };
  if (/channel(id|ids|s)?$/i.test(key) || key === 'categoryId' || key === 'parentId') return { t: 'channel', channels: channelKind(where) };
  if (/role(id|ids|s)?$/i.test(key)) return { t: 'role' };
  return { t: 'id' };
}

export function toNode(schema: unknown, where: Where): Node {
  let cur = schema;
  let nullable = false;
  let optional = false;
  let def: unknown;
  for (let i = 0; i < 12; i++) {
    const d = defOf(cur);
    if (d.typeName === 'ZodNullable') { nullable = true; cur = d.innerType; }
    else if (d.typeName === 'ZodOptional') { optional = true; cur = d.innerType; }
    else if (d.typeName === 'ZodDefault') { def ??= d.defaultValue?.(); cur = d.innerType; }
    else if (d.typeName === 'ZodEffects') cur = d.schema;
    else break;
  }
  const d = defOf(cur);
  const flags = { ...(nullable ? { nullable } : {}), ...(optional ? { optional } : {}), ...(def !== undefined && d.typeName !== 'ZodObject' ? { def } : {}) };
  const { key, module } = where;
  if (key === 'createdAt') return { ...flags, t: 'auto', auto: 'time' };
  if (key === 'avatarSet' || key === 'bannerSet') return { ...flags, t: 'auto', auto: 'keep' };
  if (module === 'timedmessages' && key === 'schedule') return { ...flags, t: 'schedule' };

  switch (d.typeName) {
    case 'ZodBoolean': return { ...flags, t: 'boolean' };
    case 'ZodEnum': return { ...flags, t: 'enum', options: [...(d.values ?? [])] };
    case 'ZodNumber': {
      if (/color/i.test(key)) return { ...flags, t: 'color' };
      const n: Node = { ...flags, t: 'number' };
      for (const c of d.checks ?? []) {
        if (c.kind === 'min') n.min = c.value;
        if (c.kind === 'max') n.max = c.value;
        if (c.kind === 'int') n.int = true;
      }
      return n;
    }
    case 'ZodString': {
      const checks = d.checks ?? [];
      if (checks.some((c) => c.kind === 'regex' && c.regex?.source.includes('17,20'))) return { ...flags, ...idNode(where) };
      if (key === 'id' && where.parent !== '') return { ...flags, t: 'key' };
      const max = checks.find((c) => c.kind === 'max')?.value;
      return { ...flags, t: 'text', ...(max !== undefined ? { max } : {}), ...(/^(content|description|message|bio)$/.test(key) ? { multiline: true } : {}) };
    }
    case 'ZodObject': {
      // `passthrough` objects (automation triggers and actions) carry different keys per type: edited as JSON.
      if (d.unknownKeys === 'passthrough') return { ...flags, t: 'json', def: def ?? passthroughStart(d) };
      const fields = Object.entries(d.shape?.() ?? {}).map(([k, child]) => ({ key: k, node: toNode(child, { module, key: k, parent: key }) }));
      return { ...flags, t: 'object', fields };
    }
    case 'ZodArray': {
      // Items inherit the list's key, so `exemptRoleIds` is a list of role pickers.
      const item = toNode(d.type, { module, key, parent: key });
      return { ...flags, t: 'list', item, ...(d.maxLength ? { max: d.maxLength.value } : {}) };
    }
    case 'ZodRecord': {
      const keys = defOf(d.keyType).values ?? (module === 'automod' && key === 'rules' ? AUTOMOD_RULES : module === 'antinuke' ? [...NUKE_ACTIONS] : module === 'logging' ? [...LOG_CATEGORIES] : []);
      if (keys.length === 0) return { ...flags, t: 'json' };
      return { ...flags, t: 'map', keys: [...keys], value: toNode(d.valueType, { module, key: 'value', parent: key }) };
    }
    default: return { ...flags, t: 'json' };
  }
}

const passthroughStart = (d: Def): Record<string, unknown> => {
  const type = d.shape?.().type;
  return type ? { type: defOf(type).values?.[0] } : {};
};

/** The form tree of one module (or `core`), or null when the bot has no settings for it. */
export function moduleTree(module: string): Node | null {
  registerModuleSchemas();
  if (module !== 'core' && !moduleSchemas.has(module)) return null;
  return toNode(module === 'core' ? CoreConfigSchema : moduleSchemas.get(module), { module, key: '', parent: '' });
}

/** The same tree with some top-level settings hidden (kept as they are, never shown): a page that draws them itself does not repeat them. */
export function hideKeys(tree: Node | null, keys: readonly string[]): Node | null {
  if (!tree || tree.t !== 'object') return tree;
  return { ...tree, fields: tree.fields.map((f) => (keys.includes(f.key) ? { key: f.key, node: { t: 'auto', auto: 'keep' } as Node } : f)) };
}
