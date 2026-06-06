# Troubleshooting: Excel Formulas and Workbook Corruption

## 1. `#REF!` and Broken Links
- **Cause**: Deleted rows/columns that were referenced in other formulas, or formula targets spanning worksheets that were renamed without updating formulas.
- **Remediation**: Audit references before removing sheets. Run `scripts/audit_sheets.py` after editing.

## 2. Silent Formula Truncation
- **Cause**: String length exceeding 255 characters in older legacy XLS formats.
- **Remediation**: Always use modern `.xlsx` format (OpenXML standard).

## 3. Numbers Formatted as Text
- **Cause**: Leading quotes `'12345` or inserting strings instead of numeric types.
- **Remediation**: Cast numbers explicitly to `float` or `int` before writing to openpyxl cell values.

