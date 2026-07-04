# syntax=docker/dockerfile:1
# Build context is the monorepo root:  docker build -f apps/server/Dockerfile .

FROM node:24-alpine AS base
RUN corepack enable && corepack prepare pnpm@10 --activate
WORKDIR /repo

# ---- Build: install workspace deps for the server only, compile TypeScript ----
FROM base AS build
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json tsconfig.base.json ./
COPY apps/server/package.json apps/server/
RUN pnpm install --filter @flexcrew/server... --frozen-lockfile --ignore-scripts
COPY apps/server apps/server
RUN pnpm --filter @flexcrew/server build \
 && pnpm --filter @flexcrew/server deploy --prod --legacy /out \
 && cp -r apps/server/dist /out/dist

# ---- Sandbox runner: the only image that talks to a container engine ----
# Build with `--target runner`. It needs a Docker socket (`-v /var/run/docker.sock:/var/run/docker.sock`), which is
# effectively root on that host, so run it on a dedicated machine and keep RUNNER_TOKEN secret.
FROM node:24-alpine AS runner
ENV NODE_ENV=production RUNNER_PORT=8090
RUN apk add --no-cache docker-cli
WORKDIR /app
COPY --from=build /out ./
EXPOSE 8090
HEALTHCHECK --interval=30s --timeout=3s --retries=3 CMD wget -qO- http://127.0.0.1:8090/health || exit 1
# The runner stays root on purpose: it must use the Docker socket, and it creates per-command work directories
# that it shares with the host daemon. Dropping to a non-root user would need a matching docker group id per host,
# and a user in that group is root-equivalent on the host anyway.
# nosemgrep: dockerfile.security.missing-user.missing-user
CMD ["node", "dist/runner/main.js"]

# ---- Runtime: production deps + compiled output only, non-root ----
FROM node:24-alpine AS runtime
ENV NODE_ENV=production PORT=8080
WORKDIR /app
COPY --from=build --chown=node:node /out ./
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/health || exit 1
CMD ["node", "dist/index.js"]
