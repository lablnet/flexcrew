---
name: commit-and-pr
description: Formulate semantic conventional Git commit messages and comprehensive, review-ready pull request descriptions.
agents: [coding]
---

# Commit & Pull Request Authoring Skill

Craft disciplined Git history and informative Pull Request documentation.

## Conventional Commit Specification
Format: `<type>(<optional scope>): <imperative subject>`

### Types
- `feat`: A new user-facing capability.
- `fix`: A bug fix.
- `refactor`: Code change that neither fixes a bug nor adds a feature.
- `perf`: Performance optimization.
- `test`: Adding or correcting tests.
- `chore`: Tooling, build scripts, or dependency updates.

## Standard Pull Request Description Template

```markdown
## Summary of Changes
- Implemented multi-stage progressive disclosure skill loader in core runtime.
- Added VM bridge script execution tool (`run_skill_script`) with artifact manifests.
- Integrated desktop split-pane layout for live artifact previews.

## Architectural Rationale
Why was this approach chosen over alternatives? (e.g. Injected registry prevents memory leaks).

## Test Coverage & Verification
- [x] Unit tests passing (`pnpm test` - 522/522 passed).
- [x] TypeScript compilation verified (`tsc --noEmit`).
- [x] Manual QA on desktop renderer split-pane toggle.
```
