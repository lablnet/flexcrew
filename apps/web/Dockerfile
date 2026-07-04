# syntax=docker/dockerfile:1
# Static build of the web app served by nginx. Build context is the monorepo root:
#   docker build -f apps/web/Dockerfile \
#     --build-arg VITE_SUPABASE_URL=https://<project>.supabase.co \
#     --build-arg VITE_SUPABASE_ANON_KEY=<publishable key> \
#     --build-arg VITE_API_URL=https://api.example.com -t flexcrew-web .
# The three values are public by design (they end up in the JavaScript bundle). Never pass secret keys here.

FROM node:24-alpine AS build
RUN corepack enable && corepack prepare pnpm@10 --activate
WORKDIR /repo

COPY pnpm-workspace.yaml pnpm-lock.yaml package.json tsconfig.base.json ./
COPY apps/web/package.json apps/web/
COPY packages/ui/package.json packages/ui/
COPY packages/client/package.json packages/client/
COPY packages/core/package.json packages/core/
RUN pnpm install --filter @flexcrew/web... --frozen-lockfile --ignore-scripts

COPY packages/ui packages/ui
COPY packages/client packages/client
COPY packages/core packages/core
COPY apps/web apps/web

ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_ANON_KEY
ARG VITE_API_URL
ENV VITE_SUPABASE_URL=$VITE_SUPABASE_URL VITE_SUPABASE_ANON_KEY=$VITE_SUPABASE_ANON_KEY VITE_API_URL=$VITE_API_URL
# Types of the workspace packages come from their built output.
RUN pnpm --filter @flexcrew/core build && pnpm --filter @flexcrew/client build && pnpm --filter @flexcrew/web build

FROM nginx:1.27-alpine AS runtime
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /repo/apps/web/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s --retries=3 CMD wget -qO- http://127.0.0.1/ >/dev/null || exit 1
