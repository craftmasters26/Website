import type { ReactNode } from "react";

export function CardSkeletons({ label }: { label: string }) {
  return (
    <div role="status">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className="grid gap-3 md:grid-cols-2">
        {[0, 1, 2, 3].map((i) => <div key={i} className="h-[76px] rounded-xl bg-surface-raised motion-safe:animate-pulse" />)}
      </div>
    </div>
  );
}

/** Shared empty, error and signed-out panel: a message and the next action. */
export function Notice({ tone, children, action }: { tone?: "danger"; children: ReactNode; action?: ReactNode }) {
  return (
    <div role={tone ? "alert" : "status"} className="rounded-xl border border-line p-5">
      <p className={tone ? "text-danger" : "text-ink-muted"}>{children}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
