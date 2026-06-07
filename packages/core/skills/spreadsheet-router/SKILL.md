---
name: spreadsheet-router
description: Intelligent spreadsheet and financial model router. Maps analytical modeling requirements (budgets, 3-statement forecasts, 13-week cash flows, cap tables, trackers) to the optimal Excel architecture and openpyxl engine.
agents: [cowork, coding, finance]
runtime: none
allowed-tools: [read_file, write_file]
---

# Spreadsheet Model Router & Financial Modeling Archetypes

Directs tabular modeling and financial calculation requests to the appropriate spreadsheet template and Excel calculation engine.

---

## 1. Spreadsheet Model Routing Matrix

| Analytical Scope | Complexity | Recommended Template Skill | Required Sheets & Invariants |
|---|---|---|---|
| Full corporate integrated financial statements | High | `template-three-statement-forecast` | Assumptions, Income Statement, Balance Sheet, Cash Flow, Supporting Debt/D&A Schedules |
| Liquidity runway & short-term treasury | High | `template-cash-flow-forecast` | 13-week weekly cash receipts, disbursements, and liquidity headroom |
| Equity ownership, SAFEs & exit waterfall | High | `template-cap-table` | Common/Preferred share classes, option pool, liquidation preferences |
| Annual departmental budget & variance tracking | Medium | `template-financial-budget` | Budget vs Actual variance %, Headcount roster, OPEX/CAPEX |
| Executive KPI scorecard & trend analysis | Medium | `template-analytics-dashboard` | KPI summary cards with sparklines, monthly trajectories |
| Portfolio project delivery & milestones | Medium | `template-project-tracker` | Multi-stream WBS, RAG status matrix, RAID log |
| Enterprise sales pipeline & quota tracking | Medium | `template-sales-pipeline` | Deal stage weighted forecast, rep attainment, win/loss cycle |

---

## 2. Handoff Protocol
1. Select the template skill to establish the formula map and sheet structure.
2. Delegate workbook generation to `xlsx` with LibreOffice formula recalculation and error scanning (load `xlsx`, then read its scripts/audit_sheets.py resource).

Finance mode must use its dedicated analysis tools and saved snapshot; request Cowork/Build for workbook creation rather than executing scripts in Finance.
