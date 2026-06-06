# Systematic Dependency Upgrade Workflow Playbook

Guidelines for safely upgrading third-party libraries across npm, pnpm, and Python ecosystems.

---

## 1. Upgrade Cadence & Strategy
- **Weekly Minor/Patch Upgrades**: Automated dependency scanners (Dependabot, Renovate) open isolated PRs for patch and minor upgrades.
- **Quarterly Major Version Upgrades**: Dedicated engineering sprint tasks for upgrading major frameworks (React, Node, TypeScript, Next.js, LangChain).

---

## 2. Step-by-Step Upgrade Procedure
1. **Audit Outdated Packages**: Run `pnpm outdated` or `pip list --outdated` to identify current vs latest versions.
2. **Review Changelogs & Migration Guides**: Read official release notes for every major version bump to identify breaking API changes and deprecations.
3. **Upgrade Isolated Group**: Upgrade packages in cohesive functional groups (e.g. upgrade all ESLint plugins together; upgrade all Vitest packages together).
4. **Clean Install & Test**:
   ```bash
   pnpm install --frozen-lockfile=false
   pnpm exec tsc --noEmit
   pnpm test
   pnpm build
   ```
5. **Security Vulnerability Audit**: Verify zero high or critical CVEs remain: `pnpm audit`.
