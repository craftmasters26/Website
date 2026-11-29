> This folder lives inside the company website repo. Deploy it with `bash deploy/deploy-boundless.sh` (from the repo root).
> The bot itself is a separate project (boundless-bot).

# Boundless website

The public website, docs and admin dashboard for the Boundless Discord bot. Next.js, 4 languages (EN, FR, ES, DE).
Served at **https://boundlessproductions.org/boundless**. It is a separate project from the bot (`boundless-bot`).

## How it fits together
- You sign in with Discord, pick a server and change settings. The site never changes a server itself: it sends a request to the bot's **internal API**, and the bot re-checks your permissions and applies it.
- So two things must be running: this website, and the bot's `api` service (`BOUNDLESS_API_URL`, default `http://127.0.0.1:9380`). `INTERNAL_API_SECRET` must be the same value in both projects.
- `packages/shared` is a copy of the same package in the bot repo. If you change it there, copy it here too.

## Run it
```
cp .env.example .env        # fill in the values
npm install
npm run dev                 # http://localhost:3000/boundless
npm test
```
Production: `docker compose -f docker/docker-compose.yml --env-file .env up -d --build` (listens on 127.0.0.1:3200).

## Put it on /boundless
See `BASE_PATH_NOTES.md` and `docs/web-deployment.md`. The nginx block is in `deploy/nginx-company-site.conf`.
