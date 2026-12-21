import type { Config } from 'tailwindcss';

const c = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  darkMode: ['selector', '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        bg: c('bg'), surface: c('surface'), raised: c('raised'), line: c('line'), edge: c('edge'),
        ink: c('ink'), muted: c('muted'),
        accent: c('accent'), 'on-accent': c('on-accent'),
        sun: c('sun'), ok: c('ok'), warn: c('warn'), danger: c('danger'), info: c('info'),
      },
      fontFamily: {
        display: ['var(--font-display)', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        body: ['var(--font-body)', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      fontSize: {
        'step--1': ['var(--step--1)', { lineHeight: '1.5' }],
        'step-0': ['var(--step-0)', { lineHeight: '1.6' }],
        'step-1': ['var(--step-1)', { lineHeight: '1.45' }],
        'step-2': ['var(--step-2)', { lineHeight: '1.25' }],
        'step-3': ['var(--step-3)', { lineHeight: '1.15', letterSpacing: '-0.01em' }],
        'step-4': ['var(--step-4)', { lineHeight: '1.05', letterSpacing: '-0.02em' }],
        'step-5': ['var(--step-5)', { lineHeight: '0.98', letterSpacing: '-0.03em' }],
      },
      borderRadius: { control: '8px', panel: '14px', sheet: '22px' },
      boxShadow: { overlay: '0 18px 48px -12px rgb(0 0 0 / 0.55)', focus: '0 0 0 3px rgb(var(--accent) / 0.45)', card: '0 1px 2px 0 rgb(0 0 0 / 0.18)' },
      transitionTimingFunction: { out: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      maxWidth: { prose: '66ch', page: '72rem' },
    },
  },
  plugins: [],
};

export default config;
