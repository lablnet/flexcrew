# XLSX Troubleshooting: Headless LibreOffice Recalculation

When writing formulas with `openpyxl`, formula results are not evaluated by Python; cells store formulas with empty cached values (`None`).

## Solution
To compute cached values so third-party readers or PDF converters see numbers instead of blank cells:
1. Run headless LibreOffice in the VM:
   ```bash
   libreoffice --headless --convert-to pdf --outdir /tmp workbook.xlsx
   ```
2. Or use `scripts/recalc_sheets.py` which triggers headless LibreOffice calculation.

## Headless LibreOffice Formula Recalculation
- Openpyxl does not evaluate formulas.
- Run `python scripts/recalc_sheets.py workbook.xlsx` to force LibreOffice headless formula evaluation.
