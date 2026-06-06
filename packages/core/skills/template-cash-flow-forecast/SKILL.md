---
name: template-cash-flow-forecast
description: Build a dynamic 13-week direct cash flow forecast or 12-month rolling liquidity runway model. Use for cash management and burn analysis.
agents: [finance, cowork]
runtime: python
requires: [openpyxl]
---

# 13-Week Cash Flow Forecast (TWCF) Skill

Use this skill when managing operational liquidity, monitoring weekly cash receipts vs. disbursements, and predicting cash runway zero-dates.

## 13-Week Operational Framework

```
WEEK 1 -> WEEK 13 (Rolling Weekly Columns)

BEGINNING CASH BALANCE
[+] CASH INFLOWS (Receipts)
    - Accounts Receivable Collections
    - Customer Subscriptions (Stripe/Card)
    - Other Operating Receipts
    = Total Operating Inflows

[-] CASH OUTFLOWS (Disbursements)
    - Payroll & Contractor Salaries (bi-weekly cycles)
    - Payroll Taxes & Employee Benefits
    - Critical Vendor AP & SaaS Tools
    - Cloud Infrastructure (AWS / Azure / GCP)
    - Facilities & Rent
    = Total Operating Outflows

[=] NET WEEKLY CASH MOVEMENT (Inflows - Outflows)
[=] ENDING CASH BALANCE (Beginning Cash + Net Movement)
[!] MINIMUM CASH BUFFER TARGET ($100,000)
[!] SURPLUS / (DEFICIT) vs. BUFFER
```
