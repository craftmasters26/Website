/** The Boundless mark: a sun resting on a horizon that runs past the edge of its frame. Same shape as public/favicon.svg. */
export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden focusable="false">
      <path d="M0 21h32" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.55" />
      <circle cx="16" cy="21" r="7" fill="rgb(var(--sun))" />
    </svg>
  );
}

export function Logo({ name = 'Boundless' }: { name?: string }) {
  return (
    <span className="inline-flex items-center gap-2.5 font-display text-step-1 font-bold tracking-tight">
      <LogoMark />{name}
    </span>
  );
}
