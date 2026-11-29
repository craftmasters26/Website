import { z } from 'zod';
import { MODULES, getModule } from './modules';

/**
 * Guild configuration model shared by the bot, the workers and the API.
 *
 * Storage (see schema.prisma): one `GuildConfig` row per (guild, module) holding that module's JSON, one
 * `ModuleState` row per (guild, module) holding the on/off toggle. A server with no rows at all is valid:
 * it gets safe defaults for everything. `module = "core"` is the guild-wide settings row.
 */
export const LANGUAGES = ['en', 'fr', 'es', 'de'] as const;
export type Language = (typeof LANGUAGES)[number];
export const CORE_MODULE = 'core';

export const snowflake = z.string().regex(/^\d{17,20}$/, 'must be a Discord id');

export const CoreConfigSchema = z.object({
  language: z.enum(LANGUAGES).default('en'),
  /** Default channel for log embeds. Individual log categories get their own routing in part 5B. */
  logChannelId: snowflake.nullable().default(null),
});
export type CoreConfig = z.infer<typeof CoreConfigSchema>;

/** Module config schemas are plain zod objects so the service can validate writes strictly. */
export type ModuleConfigSchema = z.AnyZodObject;

/**
 * Where each module registers its zod config schema (in the part that builds the module).
 * Until a module registers, its config is an empty object and any write with keys is refused.
 */
export class ModuleSchemaRegistry {
  private readonly schemas = new Map<string, ModuleConfigSchema>();
  private readonly empty: ModuleConfigSchema = z.object({});

  register(moduleId: string, schema: ModuleConfigSchema): void {
    if (!getModule(moduleId)) throw new Error(`Cannot register a config schema for unknown module "${moduleId}"`);
    if (this.schemas.has(moduleId)) throw new Error(`Config schema for module "${moduleId}" is already registered`);
    // A brand-new server has no row, so the schema must produce a valid config from nothing.
    if (!schema.safeParse({}).success) {
      throw new Error(`Config schema for module "${moduleId}" must accept {} (give every field a default)`);
    }
    this.schemas.set(moduleId, schema);
  }

  get(moduleId: string): ModuleConfigSchema {
    return this.schemas.get(moduleId) ?? this.empty;
  }

  has(moduleId: string): boolean {
    return this.schemas.has(moduleId);
  }
}

export const moduleSchemas = new ModuleSchemaRegistry();

export interface ModuleEntry {
  enabled: boolean;
  config: Record<string, unknown>;
}

/** Everything the bot needs to know about one guild. JSON-safe: it is cached in Redis as-is. */
export interface GuildConfig {
  guildId: string;
  core: CoreConfig;
  /** Every module in the registry is always present. */
  modules: Record<string, ModuleEntry>;
}

export interface StoredConfigRow {
  module: string;
  data: unknown;
  version: number;
}
export interface StoredStateRow {
  module: string;
  enabled: boolean;
}
export interface StoredGuildRows {
  configs: StoredConfigRow[];
  states: StoredStateRow[];
}

export interface BuildResult {
  config: GuildConfig;
  /** Human-readable notes about stored rows that failed validation and were replaced by defaults. */
  problems: string[];
  /** Row versions for optimistic locking. A module without a stored row is absent (treat as 0). */
  versions: Record<string, number>;
}

function formatIssues(error: z.ZodError): string {
  return error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`).join('; ');
}

function parseOrDefault<S extends z.ZodTypeAny>(schema: S, row: StoredConfigRow | undefined, label: string, problems: string[]): z.output<S> {
  if (!row) return schema.parse({});
  const parsed = schema.safeParse(row.data ?? {});
  if (parsed.success) return parsed.data;
  problems.push(`${label}: stored config is invalid and was replaced by defaults (${formatIssues(parsed.error)})`);
  return schema.parse({});
}

/**
 * Pure: turns stored rows into a complete, validated GuildConfig. Never throws on bad stored data
 * (a corrupt row must not take a server's bot down); it falls back to defaults and reports a problem.
 * Rows for modules that no longer exist are ignored.
 */
export function buildGuildConfig(guildId: string, rows: StoredGuildRows, schemas: ModuleSchemaRegistry = moduleSchemas): BuildResult {
  const problems: string[] = [];
  const byModule = new Map(rows.configs.map((r) => [r.module, r]));
  const states = new Map(rows.states.map((s) => [s.module, s.enabled]));
  const versions: Record<string, number> = {};
  for (const r of rows.configs) versions[r.module] = r.version;

  const core = parseOrDefault(CoreConfigSchema, byModule.get(CORE_MODULE), CORE_MODULE, problems);
  const modules: Record<string, ModuleEntry> = {};
  for (const def of MODULES) {
    modules[def.id] = {
      enabled: states.get(def.id) ?? def.defaultEnabled,
      config: parseOrDefault(schemas.get(def.id), byModule.get(def.id), def.id, problems) as Record<string, unknown>,
    };
  }
  return { config: { guildId, core, modules }, problems, versions };
}

/** Defaults for a server the bot has never stored anything for. */
export function defaultGuildConfig(guildId: string, schemas: ModuleSchemaRegistry = moduleSchemas): GuildConfig {
  return buildGuildConfig(guildId, { configs: [], states: [] }, schemas).config;
}
