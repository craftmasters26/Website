/**
 * Pure logic behind the feature row component (Phase 12 item 3). Kept apart from the JSX so it is unit tested.
 * A row is on (check), off (cross) or a usage count such as `3 / 25`. A lock shows only for a protected module the
 * current user may not change. Nothing here knows about plans, because every feature is free.
 */
export type FeatureStatus =
  | { kind: 'enabled' }
  | { kind: 'disabled' }
  | { kind: 'count'; used: number; max: number };

export interface UsageView {
  label: string;
  ratio: number;
  atLimit: boolean;
  nearLimit: boolean;
}

export function describeUsage(used: number, max: number): UsageView {
  const safeMax = Math.max(0, Math.floor(max));
  const safeUsed = Math.max(0, Math.floor(used));
  const ratio = safeMax === 0 ? 1 : Math.min(1, safeUsed / safeMax);
  return { label: `${safeUsed} / ${safeMax}`, ratio, atLimit: safeUsed >= safeMax, nearLimit: ratio >= 0.8 && safeUsed < safeMax };
}

/** A protected module is locked for everyone except the owner and security-role holders. Other modules are never locked. */
export function isLocked(isProtected: boolean, canChangeProtected: boolean): boolean {
  return isProtected && !canChangeProtected;
}

export interface FeatureRowLabels {
  enabled: string;
  disabled: string;
  /** `{used}` and `{max}` placeholders. */
  usage: string;
  locked: string;
}

export const DEFAULT_FEATURE_LABELS: FeatureRowLabels = {
  enabled: 'Enabled',
  disabled: 'Disabled',
  usage: '{used} of {max} used',
  locked: 'Only the server owner or a security role can change this.',
};

/** Screen-reader text for the status, so the icon is never the only signal. */
export function statusText(status: FeatureStatus, labels: FeatureRowLabels = DEFAULT_FEATURE_LABELS): string {
  if (status.kind === 'enabled') return labels.enabled;
  if (status.kind === 'disabled') return labels.disabled;
  return labels.usage.replace('{used}', String(status.used)).replace('{max}', String(status.max));
}
