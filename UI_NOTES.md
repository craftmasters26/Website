# Boundless UI notes

Tokens (src/styles.css): surface, surface-raised, ink, ink-muted, ink-faint, accent, success, warning, danger.
Buttons: `btn` plus `btn-fill` (primary), `btn-outline`, `btn-ghost`, `btn-danger` (ask for confirmation first), `btn-link`; sizes `btn-sm`, `btn-lg`; loading is `aria-busy="true"`.
Dashboard pattern: skeleton matching the layout, error with retry, helpful empty state, one column on phones and two from 768px.

## Check by hand
At 360, 768 and 1280px: /boundless, /boundless/commands, /boundless/dashboard, /boundless/appeal, /boundless/contact.
No sideways scroll, controls easy to tap, focus ring visible when tabbing, both themes readable.

## Dashboard layout
`boundless.dashboard.tsx` wraps child routes in `BoundlessDashboardLayout` (sidebar from 1024px, menu button below). Use `PageHeader`, and `CardSkeletons` / `Notice` from `states.tsx`.
Server sections open the existing dashboard at `/boundless/en/dashboard/<id>`; swap each for a route as it is ported.
`btn-azure` is gone (use `btn-fill`). `btn-sun` and `btn-ghost-night` remain for BleachDex, studio and admin pages only.
Also check /boundless/dashboard/support and one server page at 360, 768 and 1280px.
