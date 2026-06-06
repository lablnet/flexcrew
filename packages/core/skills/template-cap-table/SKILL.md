---
name: template-cap-table
description: Model startup equity capitalization tables, option pools, SAFEs, convertible notes, priced equity rounds, and post-money dilution scenarios.
agents: [finance, cowork]
runtime: python
requires: [openpyxl]
---

# Capitalization Table (Cap Table) Modeling Skill

Use this skill when modeling startup share ownership, founder splits, SAFE conversion, and investor dilution.

## Standard Cap Table Architecture

```
1. SHARE CLASSES HIERARCHY
   - Common Stock (Founders, Early Employees, Advisors)
   - Option Pool / Unallocated Options (10% - 15% post-money target)
   - Preferred Stock (Series Seed, Series A, Series B with liquidation preferences)

2. SAFE & CONVERTIBLE NOTE CONVERSION
   - Valuation Cap vs. Discount Rate conversion price determination:
     Conversion Price = MIN(Valuation_Cap / Fully_Diluted_Shares, Pre_Money_Price * (1 - Discount))
   - Post-money SAFEs vs. Pre-money SAFEs dilution impact.

3. WATERFALL ANALYSIS (Exit Scenarios)
   - Liquidation Preference (1x Non-Participating vs. Participating).
   - Common stock payout across exit valuations ($10M, $50M, $100M, $500M).
```

## Required Columns in Cap Table Worksheets
`Shareholder Name` | `Share Class` | `Initial Shares` | `Ownership % (Pre)` | `Priced Investment ($)` | `New Shares Issued` | `Post-Money Shares` | `Ownership % (Post)` | `Fully Diluted %`
