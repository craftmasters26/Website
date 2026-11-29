# Boundless website. Build from the repo root:
#   docker build -f docker/Dockerfile -t boundless-web \
#     --build-arg NEXT_PUBLIC_SITE_URL=https://boundlessproductions.org --build-arg NEXT_PUBLIC_BASE_PATH=/boundless \
#     --build-arg NEXT_PUBLIC_DISCORD_CLIENT_ID=123456789012345678 .
# NEXT_PUBLIC_* values (including the base path) are written into the pages at build time, so they are build arguments.
# Server-only secrets (SESSION_SECRET, INTERNAL_API_SECRET, DISCORD_CLIENT_SECRET, STAFF_USER_IDS) are runtime variables.
FROM node:20-bookworm-slim AS web-build
WORKDIR /app
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_BASE_PATH=/boundless
ARG NEXT_PUBLIC_DISCORD_CLIENT_ID
ARG NEXT_PUBLIC_SUPPORT_INVITE
ARG NEXT_PUBLIC_OPERATOR_NAME
ARG NEXT_PUBLIC_CONTACT_EMAIL
ARG NEXT_PUBLIC_DISCORD_PERMISSIONS
ENV NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_SITE_URL=${NEXT_PUBLIC_SITE_URL} NEXT_PUBLIC_BASE_PATH=${NEXT_PUBLIC_BASE_PATH} \
    NEXT_PUBLIC_DISCORD_CLIENT_ID=${NEXT_PUBLIC_DISCORD_CLIENT_ID} NEXT_PUBLIC_SUPPORT_INVITE=${NEXT_PUBLIC_SUPPORT_INVITE} \
    NEXT_PUBLIC_OPERATOR_NAME=${NEXT_PUBLIC_OPERATOR_NAME} NEXT_PUBLIC_CONTACT_EMAIL=${NEXT_PUBLIC_CONTACT_EMAIL} \
    NEXT_PUBLIC_DISCORD_PERMISSIONS=${NEXT_PUBLIC_DISCORD_PERMISSIONS}
COPY package.json package-lock.json* tsconfig.base.json tsconfig.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/web/package.json apps/web/
RUN npm install --no-audit --no-fund
COPY packages/shared packages/shared
COPY apps/web apps/web
RUN npm run build

FROM node:20-bookworm-slim AS web
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY --from=web-build --chown=node:node /app/apps/web/.next/standalone ./
COPY --from=web-build --chown=node:node /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=web-build --chown=node:node /app/apps/web/public ./apps/web/public
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
