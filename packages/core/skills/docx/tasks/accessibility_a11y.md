# Task: Document Accessibility (a11y) Audit & Remediation

## Key Compliance Checkpoints
1. **Document Title & Language**: Ensure core properties include a title and primary language metadata.
2. **Heading Levels**: Verify continuous heading order (no skipping levels like Heading 1 directly to Heading 3).
3. **Table Headers**: Every data table must have a recognized header row with `w:tblHeader` tag.
4. **Image Alt-Text**: All inline and floating graphic shapes must contain descriptive alternate text in their `wp:docPr` element.
5. **Color Contrast**: Text must maintain at least 4.5:1 contrast against page and table cell backgrounds.

## Running the Automated Audit
```bash
run_skill_script name="docx" script="scripts/a11y_audit.py" args=["document.docx"]
```

