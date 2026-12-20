import { z } from 'zod';
import { CORE_MODULE } from './config';
import { GiveawayCreateSchema } from './giveaways';

/** Website -> bot requests (Section 3 rule 4). Shared by the API, the processor and the dashboard so all three agree on the shape. */

export const SNOWFLAKE_PATTERN = /^\d{17,20}$/;
const Snowflake = z.string().regex(SNOWFLAKE_PATTERN, 'must be a Discord id');

/** `ChangeRequest.module` for requests that edit who is trusted or which roles are security roles. */
export const ACCESS_MODULE = 'access';
/** Largest patch the API accepts (serialized JSON). A server's whole module config is far below this. */
export const CHANGE_PATCH_MAX_BYTES = 32_768;
/** A request still pending after this long is refused instead of applied: the person may have lost their rights since. */
export const CHANGE_REQUEST_EXPIRY_MS = 10 * 60_000;
/** Open requests one server may have waiting at once. */
export const CHANGE_REQUEST_PENDING_PER_GUILD = 20;

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/** True when a value is nested too deep or has a key that could poison an object merge. Arrays and plain objects only. */
export function hasForbiddenKey(value: unknown, depth = 0): boolean {
  if (depth > 12) return true;
  if (Array.isArray(value)) return value.some((v) => hasForbiddenKey(v, depth + 1));
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (FORBIDDEN_KEYS.has(k) || hasForbiddenKey(v, depth + 1)) return true;
    }
  }
  return false;
}

const Patch = z
  .record(z.string(), z.unknown())
  .refine((p) => Object.keys(p).length >= 1 && Object.keys(p).length <= 100, 'a patch needs 1 to 100 keys')
  .refine((p) => !hasForbiddenKey(p), 'the patch has a forbidden key or is nested too deep')
  .refine((p) => JSON.stringify(p).length <= CHANGE_PATCH_MAX_BYTES, `the patch is larger than ${CHANGE_PATCH_MAX_BYTES} bytes`);

export const ChangePayloadSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('module.config'), patch: Patch }).strict(),
  z.object({ kind: z.literal('module.enabled'), enabled: z.boolean() }).strict(),
  z.object({ kind: z.literal('core.config'), patch: Patch }).strict(),
  z.object({ kind: z.literal('securityRole.add'), roleId: Snowflake }).strict(),
  z.object({ kind: z.literal('securityRole.remove'), roleId: Snowflake }).strict(),
  z.object({ kind: z.literal('trusted.add'), userId: Snowflake }).strict(),
  z.object({ kind: z.literal('trusted.remove'), userId: Snowflake }).strict(),
  /** Starts (or schedules) a giveaway from the dashboard. The bot posts the message within seconds. */
  z.object({ kind: z.literal('giveaway.create'), giveaway: GiveawayCreateSchema }).strict(),
  /** Ends an open giveaway now (the bot draws the winners within seconds). */
  z.object({ kind: z.literal('giveaway.end'), giveawayId: z.string().regex(/^[a-z0-9]{8}$/) }).strict(),
]);
export type ChangePayload = z.infer<typeof ChangePayloadSchema>;
export type ChangeKind = ChangePayload['kind'];

/** What the website sends to the API to open a request. The guild comes from the URL, never from the body. */
export const ChangeRequestInputSchema = z
  .object({
    requesterId: Snowflake,
    module: z.string().min(1).max(40).regex(/^[a-z][a-z0-9_-]*$/, 'not a module id'),
    payload: ChangePayloadSchema,
  })
  .strict();
export type ChangeRequestInput = z.infer<typeof ChangeRequestInputSchema>;

/** The `module` column a payload must carry, or null when any real module id is fine (module.* kinds). */
export function fixedModuleFor(kind: ChangeKind): string | null {
  if (kind === 'core.config') return CORE_MODULE;
  if (kind.startsWith('securityRole.') || kind.startsWith('trusted.')) return ACCESS_MODULE;
  if (kind.startsWith('giveaway.')) return 'giveaways';
  return null;
}

/** Does the row's module column fit its payload? Stops a "module.enabled" request from smuggling in core or access. */
export function moduleMatchesPayload(module: string, kind: ChangeKind): boolean {
  const fixed = fixedModuleFor(kind);
  return fixed ? module === fixed : module !== CORE_MODULE && module !== ACCESS_MODULE;
}

/** Machine-readable reasons a request is refused. The dashboard translates the code; the text after it is the English fallback. */
export const REFUSAL_CODES = [
  'invalid_payload',
  'unknown_module',
  'module_mismatch',
  'guild_unavailable',
  'not_a_member',
  'not_allowed',
  'protected_module',
  'owner_only',
  'invalid_config',
  'invalid_id',
  'exists',
  'not_found',
  'limit_reached',
  'expired',
  'try_again',
] as const;
export type RefusalCode = (typeof REFUSAL_CODES)[number];

export const formatRefusal = (code: RefusalCode, message: string): string => `${code}: ${message}`.slice(0, 500);

export function parseRefusal(text: string | null | undefined): { code: RefusalCode | null; message: string } {
  const raw = text ?? '';
  const i = raw.indexOf(': ');
  const code = i > 0 ? raw.slice(0, i) : '';
  return (REFUSAL_CODES as readonly string[]).includes(code) ? { code: code as RefusalCode, message: raw.slice(i + 2) } : { code: null, message: raw };
}
