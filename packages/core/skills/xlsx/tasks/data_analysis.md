# XLSX Task Playbook: Data Analysis & Pivot Tables

Guides analytical data processing, tabular aggregation, and structured summaries in Excel.

## Workflow
1. **Table Normalization**:
   - Ensure header row is singular and non-empty.
   - Remove blank rows and interleaved subtotal rows.
   - Format range as an Excel Table (`ListObject`) for dynamic reference.
2. **Aggregations**:
   - Use `SUMIFS`, `COUNTIFS`, and `AVERAGEIFS` with explicit criteria ranges.
   - For multi-dimensional cuts, structure clean cross-tabulation matrices.
3. **Conditional Formatting**:
   - Highlight outliers (top 10%, bottom 10%) using muted pastel fills.
   - Never use more than 2 distinct conditional rules per sheet to prevent visual fatigue.
