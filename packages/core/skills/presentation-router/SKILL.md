---
name: presentation-router
description: Intelligent presentation routing. Maps slide count, target audience (investors, board, internal team), and narrative style to the ideal presentation template and python-pptx engine.
agents: [cowork, design]
runtime: none
allowed-tools: [read_file, write_file]
---

# Presentation Deck Router & Slide Archetypes

Directs slide presentation creation requests to the optimal presentation archetype and slide layout template.

---

## 1. Presentation Deck Routing Matrix

| Presentation Intent | Slide Count | Recommended Template Skill | Primary Visual Archetype |
|---|---|---|---|
| Venture Seed / Series A Fundraising | 10 Slides | `template-pitch-deck-investor` | High-contrast, metric-focused, problem-solution-traction |
| Executive Quarterly Business Review | 8-12 Slides | `template-business-review` | Financial variance tables, RAG status cards, OKR updates |
| Market Analysis & Competitive Teardown | 7-10 Slides | `template-market-trends` | 3-column comparative matrices, trend charts |
| Monthly Operations & Service Review | 6-8 Slides | `template-operating-review` | Funnel throughput, uptime/incident charts, unit costs |
| Project Kickoff & Cross-Team Kickoff | 6-8 Slides | `template-project-kickoff`, `template-team-alignment` | Scope boundaries, RACI matrices, timeline milestones |
| High-Impact Minimalist Tech Keynote | 5-7 Slides | `template-simple-dark`, `template-simple-light` | Monochromatic hero cards, large typography callouts |

---

## 2. Handoff Protocol
1. Select the template skill to author the narrative content and speaker notes.
2. Delegate generation to `pptx` for 16:9 widescreen layout rendering and PNG visual verification.
