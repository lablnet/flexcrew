---
name: template-sales-pipeline
description: Construct a B2B sales pipeline, CRM deal tracker, and weighted revenue forecasting workbook with stage probabilities and quota attainment.
agents: [cowork, finance]
runtime: python
requires: [openpyxl]
---

# B2B Sales Pipeline & Deal Tracker Skill

Use this skill when modeling deal flow, sales cycle velocity, and weighted revenue forecasts in Excel.

## Standard Sales Pipeline Schema

```
Columns:
[Deal_ID] | [Account_Name] | [Deal_Lead] | [Stage] | [Probability_%] | [Target_ACV_$] | [Weighted_ACV_$] | [Close_Date] | [Next_Step]
```

### Stage Probability Standards
1. `Stage 0: Lead / Discovery (10%)` — Initial qualification call scheduled.
2. `Stage 1: Technical Scoping (25%)` — Architecture review & requirement validation.
3. `Stage 2: Pilot / Proof of Concept (50%)` — Trial underway with agreed success criteria.
4. `Stage 3: Business Proposal & Contract Redline (75%)` — Commercial terms under legal review.
5. `Stage 4: Closed-Won (100%)` — Signed agreement received.
6. `Stage 5: Closed-Lost (0%)` — Disqualified or lost to competitor (mandatory loss reason noted).

### Weighted Formula
`[Weighted_ACV] = [Target_ACV] * [Probability_%]`
