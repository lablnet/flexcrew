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

