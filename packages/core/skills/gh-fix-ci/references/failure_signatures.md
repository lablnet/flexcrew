# Common CI/CD Pipeline Failure Signatures & Diagnoses

| Error Pattern | Root Cause | Remediation Action |
|---|---|---|
| `Exit code 137` / `Killed` | Container ran out of memory (OOM) | Increase Node.js memory limit (`NODE_OPTIONS="--max-old-space-size=4096"`) or split test suites into shards. |
| `pnpm: lockfile not up to date` | Developer modified `package.json` without updating `pnpm-lock.yaml` | Run `pnpm install` locally, commit updated lockfile, and push. |
| `TypeError: Cannot read property of undefined` | Environment secret or API key not configured in GitHub Actions secrets | Add missing secret to repository settings; verify secret name spelling. |
| `ETIMEDOUT` / `Connection reset` | External network call inside unit test timed out | Mock external HTTP requests using MSW or Nock; unit tests must not make real network calls. |
| `Process completed with exit code 1 (lint)` | Code formatting or linting violation | Run `pnpm lint --fix` locally and commit changes. |

## CI Diagnostic Quick Reference
- **Node.js Timeout**: Async operations not awaited. Add `await` or increase test timeout in `vitest.config.ts`.
- **EADDRINUSE**: Local test server didn't cleanly exit before subsequent test file started. Use random port assignment (`port: 0`).
- **Permission Denied (`EACCES`)**: Sandbox boundary violation. Ensure tests write only to `$TMPDIR` or `$FLEXCREW_HOME`.
