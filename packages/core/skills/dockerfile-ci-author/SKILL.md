---
name: dockerfile-ci-author
description: Author optimized, minimal multi-stage Dockerfiles and secure CI/CD pipeline workflow definitions (GitHub Actions).
agents: [coding]
---

# Dockerfile & CI/CD Authoring Skill

Author production-ready container images and CI/CD pipelines following modern security and caching standards.

## Multi-Stage Dockerfile Pattern (Node.js / TypeScript)

```dockerfile
# 1. Base Stage
FROM node:20-alpine AS base
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@latest --activate

# 2. Dependency Stage
FROM base AS dependencies
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

# 3. Builder Stage
FROM dependencies AS builder
COPY . .
RUN pnpm build

# 4. Production Runner Stage (Minimal footprint)
FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
RUN addgroup --system --gid 1001 nodejs &&     adduser --system --uid 1001 appuser
COPY --from=builder --chown=appuser:nodejs /app/dist ./dist
COPY --from=dependencies --chown=appuser:nodejs /app/node_modules ./node_modules
COPY package.json ./
USER appuser
EXPOSE 3000
CMD ["node", "dist/index.js"]
```

## Security Best Practices
- Never run containers as `root`; create and drop to an unprivileged `appuser`.
- Pin base image tags to major/minor versions (never bare `:latest`).
- Use `.dockerignore` to exclude `.git`, `node_modules`, and local secrets (`.env`).
