# Deploying the website (Phase 17, part 12D)

The website is `apps/web` (Next.js). It runs as one container next to the bot's API and Redis. This guide was written from a build in a sandbox: the Docker steps were reproduced by hand there (clean install, build, run) but **the image itself was not built** (no Docker daemon), and the compose file and CI workflow were never run on a real host. Expect to fix small things on the first real deploy.

## 1. What you need
- The bot stack from `docs/deployment.md` (Postgres, Redis, API). The website talks to the API at `BOUNDLESS_API_URL` and to Redis for sessions.
- A domain with TLS in front of the website (a reverse proxy: Caddy, nginx, a cloud load balancer). Compose binds the site to `127.0.0.1:3200`; **never publish that port directly**.
- A Discord application with OAuth2 enabled. Redirect address: `https://YOUR-SITE/api/auth/callback`.

## 2. Environment
All in the root `.env` (see `.env.example`, section "Website"). Server-only values are runtime variables; `NEXT_PUBLIC_*` values are written into the pages at **build** time, so changing one means rebuilding the image.

| Variable | Where | Meaning |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | build | Public https address. Canonical links, sitemap, Open Graph, same-site checks. |
| `NEXT_PUBLIC_DISCORD_CLIENT_ID` | build | Builds the Add to Discord link (compose falls back to `DISCORD_CLIENT_ID`). |
| `NEXT_PUBLIC_SUPPORT_INVITE`, `_OPERATOR_NAME`, `_CONTACT_EMAIL`, `_DISCORD_PERMISSIONS` | build | Support link and the legal pages' operator details. **Fill the operator and contact before launch** (the legal notice shows them). |
| `SESSION_SECRET` | runtime | 32+ random characters. Signs sessions. |
| `DISCORD_CLIENT_SECRET`, `DISCORD_REDIRECT_URI` | runtime | Discord OAuth2. |
| `INTERNAL_API_SECRET`, `BOUNDLESS_API_URL` | runtime | Signed calls to the bot API (compose sets the URL to `http://api:9380`). |
| `REDIS_URL` | runtime | Sessions (compose sets it). |
| `TRUSTED_PROXY_HOPS` | runtime | Proxies in front of the site (default 1). Too low or too high lets visitors pick their own rate-limit bucket. |
| `STAFF_USER_IDS` | runtime, **also the API** | Staff panel allow-list. |
| `ERROR_REPORT_URL`, `ERROR_REPORT_TOKEN`, `RELEASE` | runtime, optional | See section 5. |

## 3. Build and run
```bash
scripts/ops/dc.sh up -d --build web       # builds the image (target "web") and starts it after redis and api are healthy
curl -s http://127.0.0.1:3200/boundless/api/healthz  # {"ok":true}
```
Without compose: `docker build -f docker/Dockerfile --target web --build-arg NEXT_PUBLIC_SITE_URL=https://YOUR-SITE ... -t boundless-web .`, then run it with the runtime variables. Apply database migrations first (`docs/deployment.md` section 6), including `0017_staff_panel`.

Reverse proxy checklist: TLS with HSTS (the site sends HSTS itself in production), forward `X-Forwarded-For` (append, do not trust a client-supplied one: that is what `TRUSTED_PROXY_HOPS` counts), pass `Host`, websockets not needed.

Local development: `npm run dev:web` (needs `npm run build -w @boundless/shared` once). `next start` prints a warning with the standalone output; use the Docker image or `node apps/web/.next/standalone/apps/web/server.js` (copy `.next/static` and `public` next to it) for production-like runs.

## 4. Monitoring and alerting
- **Liveness:** `GET /api/healthz` answers `{"ok":true}` without touching the API or Redis on purpose, so it stays up when the bot is down. Compose uses it for the container health check.
- **Is the bot reachable?** The public `/status` page shows the bot's health and any announcement staff published.
- **Prometheus (optional, `--profile monitoring`):** a blackbox-exporter container probes the health address; `docker/prometheus/alerts-web.yml` pages on a failing probe (3 minutes), warns when answers take over 3 seconds, and warns 14 days before the TLS certificate expires. The built-in target only proves the container answers. **Add your public address** (`https://YOUR-SITE/en`) as a second target so a broken proxy, DNS or certificate also pages you. Alertmanager is not included (`docs/operations.md` section 5). These files were checked for YAML syntax only.
- Also use an outside uptime service on the public address.

## 5. Error tracking
Next calls `src/instrumentation.ts` for every unhandled server error. It writes **one JSON line** to the container log (`docker compose logs web`) containing: time, error name, a scrubbed message (tokens, ids and query values removed), method, route with ids replaced, route type, release. Nothing else: no cookies, headers, bodies, users or addresses. If `ERROR_REPORT_URL` is an https address it also posts the same object there (optional bearer `ERROR_REPORT_TOKEN`), with a 3-second timeout; failures never affect the visitor. It is not tied to one vendor: point it at a log shipper or a small webhook. If you prefer Sentry, add its SDK and keep this scrubbing.

## 6. Cookies and privacy
Three items only, all strictly necessary, so no consent banner is needed under the usual rules; the cookie policy page describes each in all four languages and a test checks the code matches:
`bnd_lang` (language), `bnd_session` / `__Host-bnd_session` (sign-in session, httpOnly), `bnd_oauth` / `__Host-bnd_oauth` (short-lived sign-in check). The theme choice is browser local storage (`bnd_theme`), never sent to the server. No analytics, advertising or third-party scripts (a test greps for common ones). The privacy policy covers appeals and reports. Have a lawyer read the legal pages before launch: they are drafts written by the author, not legal advice.

## 7. CI
`.github/workflows/ci.yml`: website (typecheck, tests with the source audit, build, axe), bot API (compile, tests), bot typecheck (informational), dependency audit (informational), web image build. Never run on GitHub yet.

## 8. Rolling back
Keep the previous image tag. `docker compose up -d web` with the old tag restores the site; the database needs no change for the website alone (migration `0017` only adds tables).


## Serving Boundless at https://boundlessproductions.org/boundless

The Boundless site is built with a base path (`NEXT_PUBLIC_BASE_PATH`, default `/boundless`). Every page, `/api/*` route and `/_next/*` asset lives under it, so it shares the company domain without touching the main site.

- Public pages: `https://boundlessproductions.org/boundless/en`, `/boundless/en/features`, `/boundless/en/dashboard`, ...
- API and health: `/boundless/api/...`, `/boundless/api/healthz`
- **Build-time setting.** The base path is baked into the build. Changing it means rebuilding the image (`docker compose build web`).
- **Discord Developer Portal > OAuth2 > Redirects:** add `https://boundlessproductions.org/boundless/api/auth/callback`. Set `DISCORD_REDIRECT_URI` to the same value.
- **nginx:** add the `location /boundless` block from `deploy/nginx-boundless.conf` (the website repo) to the `boundlessproductions.org` server block. Do not strip the prefix: pass the path through unchanged to `127.0.0.1:3200`.
- **robots.txt and sitemap:** search engines only read `/robots.txt` at the domain root. Add `Disallow: /boundless/api/`, `/boundless/*/dashboard`, `/boundless/*/staff` and `Sitemap: https://boundlessproductions.org/boundless/sitemap.xml` to the main site's robots.
- Cookies are named `bnd_*` (`__Host-bnd_*` on HTTPS), so they cannot clash with the main site's login cookies.
- To serve Boundless at a domain root instead, build with `NEXT_PUBLIC_BASE_PATH=` (empty).
