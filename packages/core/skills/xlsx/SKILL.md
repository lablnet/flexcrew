---
name: xlsx
description: Create, modify, and audit Excel spreadsheets (.xlsx). Use when requested to make financial models, budgets, data trackers, or data sheets.
agents: [cowork, coding, finance, chat]
runtime: python
requires: [openpyxl]
---

# Spreadsheet (.xlsx) Skill

Generate structured, audited Excel spreadsheets with formulas, formatted headers, and data validation using Python `openpyxl`.

## Principles
1. **Formulas Over Hardcoding**: Use Excel formulas (SUM, AVERAGE, XLOOKUP, IF) for computed values rather than static numbers.
2. **Visual Formatting**:
   - Header rows with distinct background fill and bold text.
   - Freeze header panes for large tables.
   - Currency, percentages, and dates formatted explicitly (e.g., `$#,##0.00`, `0.0%`, `YYYY-MM-DD`).
3. **Multi-Tab Architecture**: Separate raw inputs/assumptions, calculations, and summary dashboard views into distinct worksheets.

## Scripts
```bash
# Recalculate and audit formulas/sheets
run_skill_script name="xlsx" script="scripts/audit_sheets.py" args=["model.xlsx"]
```


## Execution and verification contract

- These instructions do not grant tools. In Chat/Design, read instructions and request a supported specialist for file generation. Finance and DataHub retain their dedicated tools.
- Run bundled scripts through `run_skill_script`. Per-script Python packages and system binaries are declared in `scripts/requirements.json` and checked inside the VM before execution.
- Office rendering requires LibreOffice (`libreoffice` or `soffice`); page rasterization requires either Poppler (`pdftoppm`) or the PyMuPDF Python package. Install these in the VM image, never silently on the host.
- `render_xlsx.py` writes `page-<N>.png`; Office renderers accept `--emit_pdf` to retain the source-named converted PDF. A text outline is not visual verification.
- Generated files written to `$FLEXCREW_OUTPUT_DIR` are published in the successful run's artifact manifest. Rendering runs are labelled QA previews; final files must be distinguished from these intermediates.
- A missing dependency, failed conversion, or missing expected file is a failure. Report the blocker and never claim successful visual verification without inspecting the PNGs.

## Recalculate, audit, then render

1. Author formulas and styles with openpyxl; it does not calculate formula values.
2. Run `scripts/recalc_sheets.py` with the source workbook. It saves `<stem>-recalculated.xlsx` in `$FLEXCREW_OUTPUT_DIR`, leaving the input unchanged.
3. Recalculation rejects Excel error cells and absent formula caches. Explicit empty-string formula caches are valid; absent caches and empty numeric caches still fail.
4. Audit the returned workbook using `scripts/audit_sheets.py` and `--require-cache`, then render it using `scripts/render_xlsx.py`. Inspect all print pages and correct page setup if columns are cut off.
5. Deliver the recalculated XLSX, not just a verification PDF. If LibreOffice is unavailable, label the workbook uncalculated/unverified rather than claiming cached results are ready.
