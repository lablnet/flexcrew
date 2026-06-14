# Release Notes Compilation Playbook

1. **Gather Changes**: Review PRs and git commits merged since last release tag.
2. **Categorize by Customer Value**: Highlight major features first, then improvements, then fixes.
3. **Draft Customer-Centric Narrative**: Focus on benefits rather than internal code refactors.

## Release Notes Compilation Playbook

### Step 1: Aggregate Engineering Changes
- Collect merged PRs and git commits between release tags.
- Filter out internal CI maintenance, documentation typos, and build tweaks.

### Step 2: Translate to Customer Value
- Translate internal technical fixes into user benefits:
  - *Internal*: "Migrated database driver to pgx pool".
  - *Customer*: "Improved application speed and reliability during peak hours".

### Step 3: Structure & Publish
- Group into: What's New, Improvements, and Bug Fixes.
- Link to relevant documentation guides and migration walkthroughs.
