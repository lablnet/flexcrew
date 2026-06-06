# Conventional Commits Reference Specification

## Rules & Formatting Standards
1. **Imperative Mood**: Use imperative present tense in subject line: "add feature", not "added feature" or "adds feature".
2. **No Period**: Do not end the subject line with a period.
3. **Character Limits**: Keep subject line under 72 characters; wrap body paragraphs at 80 characters.
4. **Breaking Changes**: Indicate breaking changes by placing an exclamation mark after the type/scope (`feat(auth)!: replace sessions with JWT`) or via a `BREAKING CHANGE:` footer.

## Semantic Conventional Commits Examples
- `feat(billing): add Stripe webhook signature verification`
- `fix(datahub): prevent race condition when saving extraction templates`
- `perf(search): add composite GIN index on customer event attributes`
- `refactor(finance): decouple cash calculation from UI presentation`
- `chore(deps): bump vite from 5.1.0 to 5.2.0`
