# Production Dockerfile Hardening & Best Practices Playbook

Standards for building secure, minimal, reproducible container images for production services.

---

## 1. Hardening Commandments

1. **Use Minimal Base Images**:
   - Prefer Alpine Linux (`node:20-alpine`, `python:3.11-alpine`) or Google distroless base images to minimize CVE surface area.
2. **Run as Unprivileged User**:
   - Never run container processes as `root`. Create a dedicated system user:
     ```dockerfile
     RUN addgroup -S appgroup && adduser -S appuser -G appgroup
     USER appuser
     ```
3. **Multi-Stage Builds**:
   - Separate the build environment (compilers, devDependencies, header files) from the final runtime image. The runtime image should contain only compiled assets and production dependencies.
4. **Order Instructions by Cache Volatility**:
   - Place infrequently changing instructions (`package.json`, `pnpm install`) before frequently changing instructions (`COPY . .`) to maximize Docker layer caching speed.
5. **Pin Exact Versions**:
   - Pin base images and system packages to exact versions (`node:20.11.1-alpine3.19`) to prevent unexpected breakage during rebuilds.
6. **Exclude Secrets via `.dockerignore`**:
   - Always exclude `.env`, `.git`, `node_modules`, `dist`, and credentials from the build context.
