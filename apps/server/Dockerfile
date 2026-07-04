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
