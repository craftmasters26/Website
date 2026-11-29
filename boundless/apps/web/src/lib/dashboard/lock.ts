import { isProtectedModule } from '@boundless/shared';
import { isLocked } from '../featureRow';
import type { AccessView } from '../botApi';

/** A protected module is read-only for anyone who is not the owner or a security role. The bot re-checks this on every request. */
export const moduleLocked = (moduleId: string, access: Pick<AccessView, 'canManageProtected'>): boolean => isLocked(isProtectedModule(moduleId), access.canManageProtected);
