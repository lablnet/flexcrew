# Deployment Preflight Checklist

1. All automated tests pass.
2. Database migrations are backwards-compatible.
3. Environment variables configured.
4. Rollback strategy defined and tested.
5. Canary or blue/green deployment strategy selected.

## Preflight Verification Checklist (Pre-Deployment Gate)

### 1. Automated Verification
- [ ] Automated test suite: 100% passing (`pnpm test:unit` and `pnpm test:e2e`).
- [ ] Static type check: `pnpm exec tsc --noEmit` exits with 0 errors.
- [ ] Linting & code formatting: `pnpm lint` clean.
- [ ] Dependency security: `pnpm audit` has zero critical or high vulnerabilities.

### 2. Infrastructure & Environment
- [ ] Database migrations: Backwards-compatible; expand phase deployed and verified.
- [ ] Environment secrets: All required environment variables verified in target environment.
- [ ] Cloud permissions: IAM roles and service accounts verified with least privilege.
