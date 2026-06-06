# Render and Verify Inspection Loop Playbook

1. **Generate Deliverable**: Compile the document, presentation, or spreadsheet.
2. **Execute Headless Render**: Convert to visual preview images (`page-1.png`, `slide-1.png`).
3. **Inspect Visual Evidence**: Check for text clipping, broken tables, and overflow.
4. **Iterate**: Fix defect in source code and re-render until verified clean.

## Visual Render & Verify Inspection Loop

### Step 1: Headless Document Rendering
- Trigger headless LibreOffice or PDF renderer in the VM to produce preview PNGs.
- Store rendered page images in `$FLEXCREW_OUTPUT_DIR`.

### Step 2: Automated Heuristic Audit
- Check for text clipping against page margins.
- Check for awkward single-line orphan paragraphs at the top of pages.
- Verify table headers repeat across multi-page tables.

### Step 3: Defect Remediation
- Adjust font sizes, table column widths, or spacing in source file and re-render until verified.
