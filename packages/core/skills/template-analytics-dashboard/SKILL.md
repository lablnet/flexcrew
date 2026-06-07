---
name: template-analytics-dashboard
description: Structure an executive analytics metrics tracking workbook with KPI scorecards, funnel conversions, cohort retention matrices, and automated variance analysis.
agents: [cowork, finance]
runtime: python
requires: [openpyxl]
---

# Analytics Dashboard Template Skill

Use this skill when constructing a metrics workbook, business intelligence scorecard, or product performance dashboard.

## Standard Dashboard Architecture

```
[Workbook: Analytics_Dashboard.xlsx]
├── 01_Executive_KPIs    (High-level cards: ARR, CAC, LTV, Active Users, Net Churn)
├── 02_Funnel_Conversion (Top-of-funnel traffic -> Signup -> Activation -> Paid Conversion)
├── 03_Cohort_Retention  (Monthly customer/revenue retention heatmaps over 12-24 months)
└── 04_Raw_Data          (Tabular normalized records feeding summary pivot tables)
```

## Core Visual Patterns in Excel
1. **Summary Cards (Top 4 Columns)**:
   - Metric Name (9pt uppercase muted).
   - Current Value (20pt bold, e.g. `$248,500`).
   - Month-over-Month Delta with conditional indicator (`▲ +14.2% MoM` green, `▼ -3.1% MoM` red).
2. **Cohort Retention Matrix**:
   - Rows: Acquisition Month (Cohort).
   - Columns: Month 0, Month 1, Month 2 ... Month 12.
   - Formatting: 3-color conditional formatting gradient (dark green 100% -> light green 50% -> pale grey 0%).
3. **Data Integrity**: Never hardcode summary numbers; link directly to raw data using `SUMIFS`, `COUNTIFS`, or `XLOOKUP`.

## Template contract

This package is an authoring blueprint and sample brief, not a pre-rendered Office file. Read `references/blueprint.md` and `examples/sample_brief.md`, then load the target format skill before generation. Treat sample content as illustrative; never present it as user data.

Use the user's facts, preserve missing values as clearly marked placeholders, and verify all financial units, dates, formulas, and citations. Render and inspect final Office/PDF output; a text outline is insufficient. Deliver the final requested file separately from QA previews.
