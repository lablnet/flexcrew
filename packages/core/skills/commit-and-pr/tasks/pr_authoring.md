# Pull Request Authoring Playbook

Standard operating procedure for authoring institutional-grade git commits and pull request descriptions.

---

## 1. Commit Message Structure (Conventional Commits v1.0.0)

```
<type>(<optional scope>): <imperative description>

[optional body providing technical context and rationale]

[optional footer: BREAKING CHANGE, Closes #123]
```

### Type Taxonomy:
- `feat`: A new user-facing feature or API capability.
- `fix`: A bug fix.
- `refactor`: Code change that neither fixes a bug nor adds a feature.
- `perf`: Code change that improves execution performance or reduces latency.
- `test`: Adding missing tests or correcting existing tests.
- `chore`: Changes to build process, dependency toolchain, or auxiliary scripts.
- `docs`: Documentation changes only.

---

## 2. Pull Request Template & Standard Sections

Every PR must be authored with these 4 mandatory sections:

### 1. Summary of Changes
- Bulleted list of what was changed and the architectural rationale.

### 2. Motivation & Business Context
- Problem being solved and links to tracking issue (`Closes #456`).

### 3. Verification & Test Plan
- Concrete local test commands executed and results:
  ```bash
  pnpm test:unit
  pnpm build
  ```
- Screenshots or recordings for user-facing UI changes.

### 4. Breaking Changes & Migration Path
- Explicit instructions on database migrations, environment variable updates, or breaking API payload modifications.
