# Task: Clean Tracked Changes (Revisions)

## Tracked Changes Architecture
Word records revision history inline:
- Insertions: `<w:ins w:id="..." w:author="..." w:date="...">...</w:ins>`
- Deletions: `<w:del w:id="..." w:author="..." w:date="...">...</w:del>`

## Finalization Protocol
Before final publishing or client delivery, documents must be cleaned of internal redlines:
1. **Accepting Changes**: Strip `<w:del>` elements completely, unwrap `<w:ins>` keeping the inner text runs intact.
2. **Rejecting Changes**: Keep text from `<w:del>` (unwrap) and remove `<w:ins>` elements completely.

### Execution via Helper Script
```bash
run_skill_script name="docx" script="scripts/accept_tracked_changes.py" args=["redlined.docx", "--out", "clean.docx"]
```

