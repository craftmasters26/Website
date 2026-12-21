import { cx } from './cx';

/** Button styling kept out of the client-only primitives file so server components can call `buttonClass()`. */
export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

const buttonBase = 'inline-flex items-center justify-center gap-2 rounded-control font-semibold transition-colors duration-[var(--dur-fast)] disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50';
const buttonVariants: Record<ButtonVariant, string> = {
  primary: 'bg-accent text-on-accent hover:bg-accent/90',
  secondary: 'border border-edge bg-surface text-ink hover:bg-raised',
  ghost: 'text-ink hover:bg-raised',
  danger: 'bg-danger text-bg hover:bg-danger/90',
};
const buttonSizes: Record<ButtonSize, string> = { sm: 'min-h-9 px-3 py-1.5 text-step--1 max-md:min-h-11', md: 'min-h-11 px-4 py-2 text-step-0', lg: 'min-h-[3.25rem] px-6 py-2.5 text-step-1' };

export function buttonClass(variant: ButtonVariant = 'primary', size: ButtonSize = 'md', extra?: string): string {
  return cx(buttonBase, buttonVariants[variant], buttonSizes[size], extra);
}
