import { describeConfigFields, moduleSchemas, registerModuleSchemas, type ConfigField } from '@boundless/shared';

export interface ModuleView { registered: boolean; fields: ConfigField[]; complex: string[] }

/** Server side: which settings of a module a form can offer (on/off, numbers, text, choices, channel and role ids). Lists go to `complex`. */
export function describeModule(moduleId: string, config: Record<string, unknown>): ModuleView {
  registerModuleSchemas();
  const registered = moduleSchemas.has(moduleId);
  if (!registered) return { registered, fields: [], complex: [] };
  const { fields, complex } = describeConfigFields(moduleSchemas.get(moduleId), config);
  return { registered, fields, complex };
}
