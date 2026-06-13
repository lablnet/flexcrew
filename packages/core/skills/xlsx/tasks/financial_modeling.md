# XLSX Task Playbook: Financial Modeling

This playbook guides the construction of institutional-grade financial models in Excel.

## Principles of Institutional Modeling
1. **Separation of Concerns**:
   - `Assumptions` sheet: All hardcoded inputs and scenario toggles. Zero formulas. Colored light yellow with dark text (`#FFF2CC`).
   - `Calculations` sheet: Pure formula computations. Zero hardcoded numbers.
   - `Summary` / `Outputs` sheet: Executive charts, KPI tables, and financial statements.
2. **Formula Transparency**:
   - Keep formulas readable: prefer `SUMPRODUCT`, `XLOOKUP`, `INDEX(MATCH())` over deeply nested `IF` statements.
   - Avoid circular references.
   - Document logic in cell comments or adjacent annotation columns.
3. **Format Standards**:
   - Blue text (`#0000FF`): Hardcoded inputs.
   - Black text (`#000000`): Formulas and calculated values.
   - Green text (`#008000`): References to other sheets or external workbooks.
   - Red text / Red border (`#FF0000`): Audit check failures, imbalances, or negative limits.
