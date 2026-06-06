---
name: docx
description: Create, edit, redline, and comment on Microsoft Word (.docx) files with a strict render-and-verify workflow. Use when asked to generate documents, proposals, reports, format Word files, audit accessibility, or accept/track revisions.
agents: [cowork, coding, chat]
runtime: python
requires: [python-docx]
---

# DOCX Skill (Read • Create • Edit • Redline • Comment)

Use this skill when creating or modifying `.docx` files in the VM environment and verifying them visually before delivery.

## Non-negotiable: render → inspect PNGs → iterate

**You do not “know” a DOCX is satisfactory until you’ve rendered it and visually inspected page images.**
DOCX text extraction (or reading XML) will miss layout defects: clipping, overlap, missing glyphs, broken tables, spacing drift, and header/footer issues.

**Shipping gate:** before delivering any DOCX:
- Run `render_docx.py` to produce `page-<N>.png` preview images (optionally also a PDF with `--emit_pdf`)
- Inspect the generated PNGs in `$FLEXCREW_OUTPUT_DIR` to confirm layout integrity
- If anything looks off, fix the DOCX and **re-render** (repeat until verified)

**Deliverable discipline:** Rendered intermediate artifacts are for internal QA. Unless the user explicitly asks for intermediates, return only the requested final deliverable.

## Quick start (common CLI commands via run_skill_script)

```bash
# 0) Create DOCX document with title and structured markdown/text
run_skill_script name="docx" script="scripts/create_docx.py" args=["--title", "Executive Report", "--out", "outputs/report.docx"]

# 1) Render DOCX to page PNGs (visual QA)
run_skill_script name="docx" script="scripts/render_docx.py" args=["outputs/report.docx"]

# 2) Strip reviewer comments for final delivery
run_skill_script name="docx" script="scripts/comments_strip.py" args=["input.docx", "--out", "clean.docx"]

# 3) Accept tracked changes (finalization)
run_skill_script name="docx" script="scripts/accept_tracked_changes.py" args=["input.docx", "--out", "accepted.docx"]

# 4) Accessibility audit
run_skill_script name="docx" script="scripts/a11y_audit.py" args=["input.docx"]

# 5) Redact sensitive text (emails, phones)
run_skill_script name="docx" script="scripts/redact_docx.py" args=["input.docx", "redacted.docx", "--emails", "--phones"]
```

## Package Layout & Deep Guides

### Task Playbooks:
- `tasks/create_edit.md` — Authoring and editing layouts with python-docx
- `tasks/read_review.md` — Reading, extracting text, structure, tables, and metadata
- `tasks/accessibility_a11y.md` — Accessibility audits (alt text, table headers, document outline)
- `tasks/comments_manage.md` — Adding, extracting, resolving, and stripping reviewer comments
- `tasks/clean_tracked_changes.md` — Handling tracked revisions, redlines, and accept/reject flows
- `tasks/redaction_anonymization.md` — Redacting PII and scrubbing personal metadata
- `tasks/style_lint_normalize.md` — Formatting consistency, typography hierarchy, and style linting

### OOXML Technical Guides:
- `ooxml/tracked_changes.md` — Low-level `<w:ins>` and `<w:del>` markup structure
- `ooxml/comments.md` — `word/comments.xml` plumbing, comment ranges, and references
- `ooxml/hyperlinks_and_fields.md` — Internal/external hyperlinks and dynamic fields
