---
name: template-financial-budget
description: Draft comprehensive departmental, startup, or project operating budgets with revenue forecasts, OpEx line items, headcount planning, and variance tracking.
agents: [finance, cowork]
runtime: python
requires: [openpyxl]
---

# Financial Budget & Operating Plan Template Skill

Use this skill when asked to construct an annual operating budget, startup burn plan, or departmental variance tracker. When delivering as an Excel spreadsheet, use the `xlsx` skill instructions.

## Standard Multi-Worksheet Architecture

Every professional operating budget spreadsheet must be structured into at least 4 dedicated tabs:

```
[Workbook: Annual_Operating_Budget.xlsx]
├── 01_Executive_Summary   (KPI summary cards, ARR/Revenue graphs, Net Burn, Runway)
├── 02_Revenue_Model       (Driver-based revenue projections: Pricing, Volumes, Churn)
├── 03_Headcount_Plan      (Roster: Role, Department, Start Date, Salary, Benefits @ 22%)
└── 04_Operating_Expenses  (Categorized OpEx: S&M, R&D, G&A, Cloud Hosting, Software Subscriptions)
```

## Financial Formatting & Modeling Standards

1. **Cell Color-Coding Protocol**:
   - `Blue Font (#0000FF)`: Hardcoded inputs, assumptions, and historical baseline data.
   - `Black Font (#000000)`: All formula calculations (`SUM`, `AVERAGE`, `INDEX/MATCH`, `XLOOKUP`).
   - `Green Font (#008000)`: Inter-worksheet references linking tabs together.
2. **Number Formats**:
   - Currency: `$#,##0` (or `$#,##0.00` if minor units required).
   - Negative Numbers: Always in parentheses `($12,500)` or red parentheses, never trailing minus signs.
   - Percentages: `0.0%` with one decimal place.

## Standard Departmental Budget Hierarchy

```
1. REVENUE / GROSS INFLOWS
   1.1 Subscription ARR / Monthly Recurring Revenue
   1.2 Professional Services & Implementation Fees
   [TOTAL REVENUE]

2. COST OF GOODS SOLD (COGS)
   2.1 Cloud Hosting & Data Infrastructure (AWS/GCP)
   2.2 Third-Party API Costs (OpenAI, Stripe Fees)
   2.3 Customer Support & Success Salaries
   [GROSS PROFIT] = Total Revenue - COGS
   [GROSS MARGIN %] = Gross Profit / Total Revenue

3. OPERATING EXPENSES (OpEx)
   3.1 Research & Development (Engineering Salaries, Tooling)
   3.2 Sales & Marketing (Paid Ad Spend, Conferences, SDR Comms)
   3.3 General & Administrative (Legal, Accounting, Rent, Insurance)
   [TOTAL OPERATING EXPENSES]

4. OPERATING INCOME / NET BURN
   [EBITDA] = Gross Profit - Total OpEx
   [NET MONTHLY CASH BURN]
   [PROJECTED RUNWAY (MONTHS)] = Cash Balance / Monthly Burn
```

## Python Build Recipe (openpyxl)
```python
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side

wb = openpyxl.Workbook()
ws_sum = wb.active
ws_sum.title = "Executive_Summary"

# Header Formatting
header_fill = PatternFill(start_color="1F2937", end_color="1F2937", fill_type="solid")
header_font = Font(name="Calibri", size=11, bold=True, color="FFFFFF")

# Add KPI Headers
headers = ["Metric", "FY26 Budget", "FY26 Actual", "Variance ($)", "Variance (%)"]
ws_sum.append(headers)

for col_num in range(1, len(headers) + 1):
    cell = ws_sum.cell(row=1, column=col_num)
    cell.fill = header_fill
    cell.font = header_font
    cell.alignment = Alignment(horizontal="center")
```
