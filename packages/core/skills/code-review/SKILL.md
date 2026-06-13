---
name: code-review
description: Conduct rigorous, multi-factor architectural, security, and quality code reviews across pull requests, diffs, or files. Use when asked to review code or PRs.
agents: [review, coding]
---

# Code Review Skill

Conduct thorough, objective code reviews prioritizing correctness, security, architectural integrity, and long-term maintainability.

## 6-Pillar Review Rubric

Every code review must assess the changes against these 6 dimensions:

### 1. Correctness & Business Logic Invariants
- Does the code accurately fulfill the specified domain behavior?
- Are off-by-one errors, empty collections, null/undefined pointers, or division-by-zero properly defended?
- Are state mutations atomic and idempotent?

### 2. Security & Defensive Programming (OWASP Top 10)
- **Input Validation**: Never trust external or foreign input; ensure parameters are sanitized and bounded.
- **SQL / Command Injection**: Verify parameterized queries, ORM bounds, or safe escaping.
- **Authentication & Authorization**: Is access control enforced at every endpoint/mutation?
- **Sensitive Data & Secrets**: Ensure no credentials, API keys, or PII are logged or committed.

### 3. Architecture & Separation of Concerns (SoC)
- Does the module have a single, unambiguous responsibility (SRP)?
- Are database or transport concerns leaking into business logic?
- Are dependencies explicitly injected rather than imported ambiently?

### 4. Concurrency, Race Conditions & Resource Leaks
- Are async promises handled with appropriate error boundaries?
- Are database connections, file handles, streams, and timers properly closed in `finally` blocks?
- Is there risk of deadlock or concurrent mutation on shared state?

### 5. Performance & Algorithmic Complexity
- Are there unindexed database queries or accidental $O(N^2)$ nested loops?
- Are large collections paginated or streamed rather than loaded entirely into memory?

### 6. Test Coverage & Verifiability
- Do unit/integration tests cover both the happy path and failure/edge cases?
- Are tests deterministic (no hardcoded sleeps or unseeded randoms)?

## Review Feedback Formatting
Categorize all review comments using conventional severity prefixes:
- `[BLOCKER]`: Critical bug, data loss risk, or security vulnerability that must be fixed before merging.
- `[WARNING]`: Architectural smell, missing test coverage, or unhandled edge case.
- `[SUGGESTION]`: Minor stylistic or readability improvement.
- `[QUESTION]`: Inquiring about non-obvious design choices or historical context.
- `[PRAISE]`: Commending elegant, clean solutions.
