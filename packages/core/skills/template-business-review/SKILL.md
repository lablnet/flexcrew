---
name: template-business-review
description: Structure an executive Quarterly Business Review (QBR) presentation deck. Use when building a QBR, executive review, or departmental retrospective.
agents: [cowork, design]
runtime: python
requires: [python-pptx]
---

# Quarterly Business Review (QBR) Presentation Template Skill

Use this skill when asked to author a quarterly business review, department update, or board presentation. When creating a presentation deck, use the `pptx` skill instructions.

## Standard 10-Slide QBR Deck Architecture

```
Slide 1: Title & Executive Overview
• Title: Q3 2026 Executive Business Review
• Subtitle: Performance, Strategic Milestones & Q4 Priorities
• Metadata: Presenter, Date, Division

Slide 2: Quarter Highlights & Major Wins
• 3 Big Rocks completed (e.g., Enterprise Launch, ISO 27001 Certification, +34% YoY ARR)
• Visual KPI scorecard callout

Slide 3: Financial Performance vs. Budget
• Revenue / ARR Actual vs. Plan
• Gross Margin & Contribution Margin
• Operating Expense & Net Burn variance table

Slide 4: Customer & Sales Pipeline Dynamics
• New Logo Acquisition & ACV (Average Contract Value)
• Net Dollar Retention (NDR) & Churn Analysis
• Key Closed-Won and Closed-Lost takeaways

Slide 5: Product & Engineering Milestones Delivered
• Major feature launches and infrastructure upgrades
• Availability SLO performance (99.98% achieved)
• Cycle time & sprint delivery velocity

Slide 6: Operational Misses & Root-Cause Retrospective
• What targets did we miss? (No sugarcoating)
• Root-cause postmortem analysis
• Corrective adjustments applied

Slide 7: Market & Competitive Landscape Update
• Competitor moves, pricing shifts, customer feedback trends
• Regulatory or macroeconomic changes

Slide 8: Key Strategic Initiatives for Next Quarter
• Pillar 1: Scale European Enterprise GTM
• Pillar 2: Core Platform Multi-Tenancy Architecture
• Pillar 3: SOC2 Type II Audit Compliance

Slide 9: Resource & Headcount Allocation
• Critical hires needed this quarter
• Budget requests / capex requirements

Slide 10: Decision Gate & Executive Q&A
• Summary of explicit board / leadership approvals requested today
• Open discussion prompts
```

## Presentation Design Discipline (pptx)
- **16:9 Widescreen Aspect Ratio**: Always enforce 16:9 widescreen layout (`13.333 in x 7.5 in`).
- **Typography**: Single dominant modern sans font (Calibri / Arial), headers 32pt bold, body 14pt-16pt.
- **Data Callouts**: Use bold visual metric cards (`$4.2M ARR` in 44pt text) rather than burying numbers in paragraphs.

## Template contract

This package is an authoring blueprint and sample brief, not a pre-rendered Office file. Read `references/blueprint.md` and `examples/sample_brief.md`, then load the target format skill before generation. Treat sample content as illustrative; never present it as user data.

Use the user's facts, preserve missing values as clearly marked placeholders, and verify all financial units, dates, formulas, and citations. Render and inspect final Office/PDF output; a text outline is insufficient. Deliver the final requested file separately from QA previews.
