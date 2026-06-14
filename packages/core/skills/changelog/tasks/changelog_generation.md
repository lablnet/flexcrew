# Changelog Generation Playbook

1. **Extract Git Commits**: Parse git commit log since the last release tag.
2. **Group by SemVer Category**: Classify into Added, Changed, Deprecated, Removed, Fixed, Security.
3. **Format Markdown**: Output clean entries conforming to Keep a Changelog v1.1.0.

## Step-by-Step Changelog Generation Workflow

1. **Collect Commits**: Execute `git log <last_tag>..HEAD --oneline` to aggregate changes.
2. **Filter Noise**: Omit internal build chores, typo fixes, and merge commits.
3. **Classify Changes**:
   - Features (`feat:`) -> `### Added`
   - Breaking changes or updates (`refactor:`, `perf:`) -> `### Changed`
   - Deprecations -> `### Deprecated`
   - Removals -> `### Removed`
   - Bug fixes (`fix:`) -> `### Fixed`
   - Security patches -> `### Security`
4. **Draft Consumer Summaries**: Write clear imperative bullet points linking to PR numbers.
