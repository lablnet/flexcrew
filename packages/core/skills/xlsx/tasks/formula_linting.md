# XLSX Task Playbook: Formula Linting & Quality Assurance

Protocol for detecting formula corruption, broken references, and performance bottlenecks.

## Check Procedure
1. Scan for Excel error tokens: `#REF!`, `#DIV/0!`, `#VALUE!`, `#NAME?`, `#N/A`, `#NUM!`, `#NULL!`.
2. Verify range bounds: ensure `SUM(A1:A50)` does not omit row 51 when new data is appended.
3. Verify volatile functions: minimize usage of `OFFSET()`, `INDIRECT()`, `TODAY()`, and `NOW()` in large calculation sheets.
4. Execute `python scripts/audit_sheets.py workbook.xlsx` to run automated verification.

## Excel Formula Linting Procedure
1. Scan for formula errors (`#REF!`, `#DIV/0!`, `#VALUE!`, `#NAME?`).
2. Verify range bounds on sum and lookup formulas.
3. Execute `python scripts/audit_sheets.py workbook.xlsx` to verify workbook health.
