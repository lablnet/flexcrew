# Semantic Versioning (SemVer 2.0.0) Risk Evaluation Matrix

Comprehensive guide for assessing risk levels when reviewing dependency version bumps.

---

## 1. Version Increment Risk Categories

| Version Bump | Notation | Risk Level | Validation Required | Auto-Merge Policy |
|---|---|---|---|---|
| **Patch** | `0.0.X` | Low | Run unit tests; check for regressions in fixed bugs | Allowed after green CI |
| **Minor** | `0.X.0` | Moderate | Run unit + integration tests; audit deprecation logs | Allowed after green CI and peer review |
| **Major** | `X.0.0` | High | Full manual review; code refactor for breaking APIs; smoke test | Strict manual approval required |

---

## 2. Pre-Release & Transitive Gotchas
- **Peer Dependency Conflicts**: When upgrading a major library, verify that plugins or auxiliary packages support the new major peer dependency.
- **Transitive Vulnerabilities**: If a vulnerability exists in a transitive sub-dependency, use pnpm overrides (`pnpm.overrides` in `package.json`) to force resolution to a patched sub-version without waiting for upstream releases.
- **Lockfile Integrity**: Always commit updated lockfiles (`pnpm-lock.yaml`, `poetry.lock`) alongside `package.json` to prevent non-deterministic CI builds.
