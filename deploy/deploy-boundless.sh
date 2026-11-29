#!/bin/bash
# Build and (re)start the Boundless website + dashboard (the /boundless part of boundlessproductions.org).
# Separate from deploy-web.sh on purpose: a Boundless problem can never break the company site's deploy.
#   Needs: boundless/.env (copy boundless/.env.example), and the Boundless bot's internal API running (127.0.0.1:9380).
#   Runs on 127.0.0.1:3200 (3000 = company site, 3100 = deploy-web.sh smoke test).
set -euo pipefail
cd "$(dirname "$0")/../boundless"
[ -f .env ] || { echo "Missing boundless/.env (copy boundless/.env.example and fill it in)."; exit 1; }
docker compose -f docker/docker-compose.yml --env-file .env up -d --build
for i in $(seq 1 40); do
  if curl -fsS http://127.0.0.1:3200/boundless/api/healthz >/dev/null 2>&1; then echo "Boundless is healthy: https://boundlessproductions.org/boundless"; exit 0; fi
  sleep 2
done
echo "Boundless did not become healthy. Check: docker compose -f boundless/docker/docker-compose.yml logs web"; exit 1
