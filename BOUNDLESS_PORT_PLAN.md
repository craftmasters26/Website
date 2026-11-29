# Boundless inside this site (same place as BleachDex)

BleachDex lives in `src/routes/bleachdex.*.tsx`. Boundless now lives in `src/routes/boundless.*.tsx`, with its own header/footer
(`src/components/boundless/`), copy (`src/lib/boundless/copy.ts`) and live-data helpers.

## Stage 1: done in this zip (public pages, English)
/boundless (home with live numbers), features, guide, commands (search + filter), changelog, status (live), security, reputation, support,
terms, privacy, cookies, legal-notice. Server routes: `GET /api/boundless/stats`, `GET /api/boundless/status` (signed calls to the bot's internal API).
Sitemap and robots updated. NOT run: install, typecheck, build. `src/routeTree.gen.ts` is generated: `npm run dev` or `npm run build` regenerates it.

## Still in the old Next.js app (boundless/ folder, served by nginx for /boundless/{en,fr,es,de,api,_next})
Dashboard (36 pages), docs, public leaderboards, staff panel, sign-in, appeal and report forms, French/Spanish/German.
These need Discord sign-in with the `guilds` scope, Redis sessions and the ChangeRequest pipeline. That is security-sensitive and is ported in later stages:
- Stage 2: sign-in + sessions + API (server routes under `server/routes/api/boundless/`), appeal/report forms
- Stage 3: dashboard pages as `boundless.dashboard.*.tsx`
- Stage 4: leaderboards, docs, staff panel, FR/ES/DE, then delete `boundless/`

## Env (build time, all optional)
VITE_BOUNDLESS_CLIENT_ID (Add to Discord), VITE_BOUNDLESS_PERMISSIONS, VITE_OPERATOR_NAME; runtime: BOUNDLESS_API_URL, INTERNAL_API_SECRET (same value as the bot's).
