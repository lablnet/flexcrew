# Pull Request Patch Verification Standards

Guidelines for testing, validating, and committing review feedback patches.

---

## 1. Pre-Commit Verification Checklist
- [ ] **Targeted Edit Scope**: Verify via `git diff` that only lines relevant to the reviewer's comment were modified.
- [ ] **Type Checking**: Run `pnpm exec tsc --noEmit` to confirm no subtle type regressions were introduced.
- [ ] **Unit Test Suite**: Run `pnpm test` ensuring all existing tests pass alongside any newly added regression tests.
- [ ] **Linter & Formatter**: Run `pnpm lint` and `pnpm format` ensuring code conforms to project styling conventions.

---

## 2. Commit & Communication Guidelines
- Use conventional commits for review patches: `fix(auth): address review feedback on token expiration check`.
- Respond courteously to the reviewer thread: *"Updated in commit `abc1234`—added boundary null check and test case."*
