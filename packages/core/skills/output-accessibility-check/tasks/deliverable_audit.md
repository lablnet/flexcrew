# Document Deliverable Accessibility Audit Playbook

1. **Heading Tagging**: Ensure headings in DOCX/PDF follow true H1-H6 hierarchy.
2. **Table Header Rows**: Verify table header rows are marked with `cantSplit` and `tblHeader`.
3. **Alt Text on Embedded Visuals**: Ensure all charts and images have descriptive alt text.

## Document Deliverable Accessibility Audit Workflow
1. **Tagged Structure**: Ensure PDF or Word document contains true tag hierarchies (H1 -> H2 -> H3).
2. **Table Header Integrity**: Ensure table headers repeat across multi-page tables (`<w:tblHeader/>`).
3. **Visual Contrast**: Verify all text meets minimum 4.5:1 contrast against page backgrounds.

### Document Validation Commands
- For Word documents: run `run_skill_script name="docx" script="scripts/a11y_audit.py" args=["output.docx"]`.
- Inspect generated audit reports in `$FLEXCREW_OUTPUT_DIR`.
