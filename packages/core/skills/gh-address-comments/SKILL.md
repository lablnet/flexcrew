---
name: gh-address-comments
description: Ingest, triage, and implement feedback on pull request reviews. Use when responding to reviewer comments, implementing requested code changes with minimal blast radius, verifying fixes locally, and crafting clear, courteous replies.
agents: [coding]
runtime: none
allowed-tools: [read_file, write_file, edit_file, text_search]
---

# Pull Request Review Comment Resolution Skill

Governs the systematic remediation of reviewer feedback on GitHub pull requests.

---

## 1. Resolution Methodology

1. **Triage & Classification**:
   - Categorize comments into: Blockers (bugs/security), Architectural Suggestions, and Minor Nits/Formatting.
2. **Minimal Blast Radius**:
   - Make precise, surgical changes addressing the specific comment without refactoring unrelated code.
3. **Verification**:
   - Re-run local test suites to ensure zero regressions before committing.
4. **Courteous Communication**:
   - Reply directly to each comment thread citing the specific commit or line change.

---

## 2. Package Structure
- `tasks/comment_resolution.md`: Step-by-step triage and commit workflow.
- `references/patch_verification.md`: Verification protocols for PR branches.
