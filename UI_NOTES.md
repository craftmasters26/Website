# Boundless UI notes

Tokens (src/styles.css): surface, surface-raised, ink, ink-muted, ink-faint, accent, success, warning, danger.
Buttons: `btn` plus `btn-fill` (primary), `btn-outline`, `btn-ghost`, `btn-danger` (ask for confirmation first), `btn-link`; sizes `btn-sm`, `btn-lg`; loading is `aria-busy="true"`.
Dashboard pattern: skeleton matching the layout, error with retry, helpful empty state, one column on phones and two from 768px.

## Check by hand
At 360, 768 and 1280px: /boundless, /boundless/commands, /boundless/dashboard, /boundless/appeal, /boundless/contact.
No sideways scroll, controls easy to tap, focus ring visible when tabbing, both themes readable.

## Dashboard
There is one dashboard: `/boundless/en/dashboard` (Next.js app). `/boundless/dashboard` and anything under it redirect there.
