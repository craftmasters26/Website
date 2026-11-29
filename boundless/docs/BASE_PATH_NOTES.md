# Boundless at /boundless: change notes

Goal: everything Boundless lives at https://boundlessproductions.org/boundless (pages, API, assets), next to the company site.

## What changed
- `src/lib/basePath.ts` (new): one `BASE_PATH` (default `/boundless`, env `NEXT_PUBLIC_BASE_PATH`, empty = root), plus `withBase()` / `stripBase()`.
- `next.config.mjs`: `basePath` set from the same value.
- `pagePath()` / `docsHref()` now return the full path with the base (every link, canonical, hreflang, sitemap URL, RSS link).
- Plain fetch calls (`apiFetch`, report and appeal forms), language switcher, 404 link, sign-in link, metadata icon, OG image: prefixed.
- Discord OAuth: callback is `https://boundlessproductions.org/boundless/api/auth/callback`; post-login redirects stay inside `/boundless`.
- robots/sitemap paths prefixed; RSS guid fixed.
- Docker: build arg `NEXT_PUBLIC_BASE_PATH`, host port 3000 -> **3200** (the company site uses 3000), health check and Prometheus probe at `/boundless/api/healthz`.
- Website repo: `deploy/nginx-boundless.conf` has a `location /boundless` block -> `127.0.0.1:3200`.
- Tests updated for the new paths; 3 new base-path tests.

## Your steps
1. Discord Developer Portal > OAuth2 > Redirects: add `https://boundlessproductions.org/boundless/api/auth/callback` (and set `DISCORD_REDIRECT_URI` to it).
2. `.env`: `NEXT_PUBLIC_SITE_URL=https://boundlessproductions.org`, `NEXT_PUBLIC_BASE_PATH=/boundless`.
3. Rebuild: `docker compose build web && docker compose up -d web` (the base path is baked in at build time).
4. Add the nginx block, then `nginx -t && systemctl reload nginx`.
5. Add the Boundless robots/sitemap lines to the main site's robots.txt (see docs/web-deployment.md).
6. Check: `/boundless` redirects to `/boundless/en`, sign-in returns you to `/boundless/en/dashboard`, `/boundless/api/healthz` returns ok.

## Not verified
This environment has no network, so dependencies could not be installed: **`tsc`, vitest and `next build` were NOT run.** Run `npm test -w @boundless/web` and `npm run build -w @boundless/web` and send me any error.
Left as is on purpose: `redirect()` from next/navigation (Next adds the base path itself), cookie `Path=/` (required by `__Host-` cookies).

## Separate repos
This website is now its own project (`boundless-website`) and the bot is `boundless-bot`. Only `INTERNAL_API_SECRET` and the API address (`BOUNDLESS_API_URL`) connect them. Run `npm install` once in each project to create a fresh lock file.
