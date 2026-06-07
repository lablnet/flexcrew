---
name: template-three-statement-forecast
description: Build a fully integrated dynamic Three-Statement financial model (Income Statement, Balance Sheet, Cash Flow) with supporting debt, working capital, and depreciation schedules.
agents: [finance, cowork]
runtime: python
requires: [openpyxl]
---

# Three-Statement Financial Forecast Template Skill

Use this skill when building an institutional 3-statement financial model in Excel. When writing `.xlsx` workbooks, apply the `xlsx` skill instructions.

## The Integration Triangle (Non-Negotiable)

```
        ┌────────────────────────────────────────────────────────┐
        │                   INCOME STATEMENT                     │
        │  Revenue -> COGS -> Gross Profit -> OpEx -> Net Income │
        └───────────────────────────┬────────────────────────────┘
                                    │ Net Income flows to Cash Flow & Retained Earnings
                                    ▼
        ┌────────────────────────────────────────────────────────┐
        │                 CASH FLOW STATEMENT                    │
        │  Operating (Net Income + D&A - Delta WC)               │
        │  Investing (CapEx)                                     │
        │  Financing (Debt / Equity issuance)                    │
        │  = Net Change in Cash                                  │
        └───────────────────────────┬────────────────────────────┘
                                    │ Ending Cash flows to Balance Sheet
                                    ▼
        ┌────────────────────────────────────────────────────────┐
        │                     BALANCE SHEET                      │
        │  Assets (Cash, AR, Inventory, PP&E)                    │
        │  Liabilities (AP, Accrued Expenses, Debt)              │
        │  Equity (Common Stock + Retained Earnings)             │
        │  CHECK: Total Assets - (Liabilities + Equity) == 0     │
        └────────────────────────────────────────────────────────┘
```

## Standard Multi-Tab Architecture

1. `01_Summary`: Executive KPI dashboard (Revenue CAGR, Gross Margin, EBITDA Margin, Cash Runway).
2. `02_Assumptions`: Global inputs (Volume growth, pricing tiers, inflation, DSO, DPO, tax rates).
3. `03_Income_Statement`: Historical (3 years) + Forecast (5 years) monthly or quarterly.
4. `04_Balance_Sheet`: Assets, Liabilities, Equity with automated balance check formula:
   `=IF(ROUND(Total_Assets - (Total_Liab + Total_Equity), 2) = 0, "BALANCED", "ERROR: OUT OF BALANCE")`.
5. `05_Cash_Flow`: Operating, Investing, and Financing activities.
6. `06_Schedules`: Supporting schedules for Working Capital, Depreciation (PP&E roll-forward), and Debt/Interest.

## Cell Color Coding & Modeling Discipline
- **Blue (#0000FF)**: Hardcoded inputs and historical data.
- **Black (#000000)**: All calculations and formulas.
- **Green (#008000)**: Links to other worksheets.
- **Red Background (#FEE2E2)**: Check cells indicating imbalance or formula failure.

## Template contract

This package is an authoring blueprint and sample brief, not a pre-rendered Office file. Read `references/blueprint.md` and `examples/sample_brief.md`, then load the target format skill before generation. Treat sample content as illustrative; never present it as user data.

Use the user's facts, preserve missing values as clearly marked placeholders, and verify all financial units, dates, formulas, and citations. Render and inspect final Office/PDF output; a text outline is insufficient. Deliver the final requested file separately from QA previews.
