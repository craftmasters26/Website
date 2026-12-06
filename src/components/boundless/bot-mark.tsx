/** The Boundless Bot mark: a sun resting on a horizon that runs past the edge of its frame. Same shape as the dashboard logo. */
export function BotMark({ size = 30, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <path d="M0 21h32" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.55" />
      <circle cx="16" cy="21" r="7" fill="#FFC878" />
    </svg>
  );
}
