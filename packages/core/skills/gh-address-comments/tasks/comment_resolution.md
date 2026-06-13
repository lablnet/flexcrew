# PR Review Comment Resolution Playbook

1. **Ingest Comments**: Read all review feedback threads on the pull request.
2. **Triage**: Separate blocking bugs and security requests from optional stylistic suggestions.
3. **Minimal Blast Radius**: Implement targeted changes addressing the feedback without editing unrelated code.
4. **Local Verification**: Run all unit and build checks locally before pushing.
5. **Clear Replies**: Respond to each thread citing specific lines changed.

## Review Comment Resolution Protocol

### Step 1: Systematic Comment Ingestion
- Enumerate all review threads and classify into:
  - Critical Blockers (Architectural flaws, bugs, security issues).
  - Polish Suggestions (Naming clarity, code comments, test coverage).
  - Informational / Questions (Clarifying design intent).

### Step 2: Atomic Implementation & Local Test
- Implement minimal, focused edits addressing specific feedback.
- Avoid modifying adjacent or unrelated files to keep PR diffs readable.
- Run local unit tests to ensure zero regressions.

### Step 3: Thread Resolution & Follow-Up
- Post polite, concise replies to each comment thread citing the specific commit hash.
