---
name: template-strategy-memo
description: Structure an executive strategy memorandum evaluating strategic options, trade-offs, financial impact, and execution plans. Use when drafting a strategy memo or decision paper (supports Word .docx and Markdown formats).
agents: [cowork, chat]
---

# Strategy Memorandum Template Skill

Use this skill when drafting an executive decision document, board memo, or market expansion paper. When delivering as a Word document, use the `docx` skill instructions.

## Standard Document Architecture

```markdown
# STRATEGY MEMORANDUM

**TO:** [Executive Committee / Board of Directors]  
**FROM:** [Author Name / Strategy Team]  
**DATE:** [YYYY-MM-DD]  
**SUBJECT:** [Strategic Decision: e.g., Expansion into Enterprise Healthcare Market]  

---

## 1. Executive Summary & Recommendation
- **Core Question**: What decision is this memorandum asking leadership to make?
- **Bottom-Line Recommendation**: 1-2 sentence unambiguous statement of the recommended path.
- **Key Financial Impact**: Required capital investment, projected IRR/payback, and 3-year revenue potential.
- **Urgency / Window of Opportunity**: Why this decision must be made now.

---

## 2. Context & Problem Framing
- **Market Dynamics**: Industry shifts, macro trends, competitor moves, or customer demand signals driving this opportunity.
- **Internal Baseline**: Current company capabilities, deficiencies, and strategic relevance.
- **The Cost of Inaction**: What happens if the status quo is maintained over the next 18-24 months.

---

## 3. Strategic Alternatives Evaluated

Compare at least 3 distinct options (including the Status Quo):

| Dimension | Option A: Status Quo | Option B: Organic Build | Option C: Partner / M&A (Recommended) |
| :--- | :--- | :--- | :--- |
| **Description** | Maintain current trajectory | Build in-house capability | Partner with [Platform] |
| **Capital Required** | $0 | $2.4M over 18 mos | $850k integration + rev-share |
| **Time-to-Market** | N/A | 14-16 months | 4-6 months |
| **Strategic Upside**| Low | Full IP ownership | Rapid market capture |
| **Execution Risk**  | High (obsolescence) | High (talent hiring) | Medium (partner alignment) |

---

## 4. Deep-Dive on Recommended Option
- **Operational Blueprint**: Key workstreams, technology requirements, and organizational adjustments.
- **Unit Economics & Pro-Forma Impact**:
  - Year 1: Investment phase ($X burn, Y customer pilot targets).
  - Year 2: Break-even run-rate ($A ARR, B% gross margin).
  - Year 3: Scaling ($Z ARR).
- **Go-to-Market (GTM) Strategy**: ICP (Ideal Customer Profile), sales channels, pricing tiering.

---

## 5. Comprehensive Risk & Mitigation Matrix

| Category | Risk Factor | Likelihood | Impact | Concrete Mitigation Strategy |
| :--- | :--- | :---: | :---: | :--- |
| **Regulatory** | Compliance scrutiny | Med | High | Pre-cleared audit with external counsel |
| **Technical**  | Integration latency | Low | Med | Dedicated infrastructure bridge team |
| **Market**     | Competitor counter-move | High | Med | First-mover exclusivity agreement for 12 mos |

---

## 6. Implementation Gateway & Next Steps
- **Immediate Decisions Required**: Explicit sign-off items from today's review.
- **90-Day Milestone Gateway**:
  - Day 1-30: Term sheet finalization & legal review.
  - Day 31-60: Engineering sprint zero & pilot customer recruitment.
  - Day 61-90: Beta deployment with 3 charter enterprise customers.
```

## Formatting & Delivery Instructions
- If the output is a standalone Markdown document, preserve clear table formatting and bold callouts.
- If the user requested a Word document (`.docx`), trigger `use_skill name="docx"`, apply standard executive margins (1-inch), Arial/Calibri typography, and verify layout with `render_docx.py`.

## Template contract

This package is an authoring blueprint and sample brief, not a pre-rendered Office file. Read `references/blueprint.md` and `examples/sample_brief.md`, then load the target format skill before generation. Treat sample content as illustrative; never present it as user data.

Use the user's facts, preserve missing values as clearly marked placeholders, and verify all financial units, dates, formulas, and citations. Render and inspect final Office/PDF output; a text outline is insufficient. Deliver the final requested file separately from QA previews.
