import type { ReactNode } from 'react';

/** Signed-in pages are per person: never prerendered, never cached. */
export const dynamic = 'force-dynamic';

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
