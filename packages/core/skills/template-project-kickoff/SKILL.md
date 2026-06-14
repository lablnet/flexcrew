---
name: template-project-kickoff
description: Structure a comprehensive project kickoff presentation deck or charter covering scope, milestones, RACI matrix, architecture, and governance.
agents: [cowork, coding]
runtime: python
requires: [python-pptx]
---

# Project Kickoff Presentation Template Skill

Use this skill when preparing a formal project kickoff deck for executive sponsors and delivery teams. When generating slides, follow the `pptx` skill instructions.

## Standard 8-Slide Kickoff Deck Structure

```
Slide 1: Title & Charter Overview
• Project Name, Executive Sponsor, Tech Lead, Target Launch Date

Slide 2: Strategic Vision & Why Now
• Business context, strategic problem being solved, expected ROI

Slide 3: Project Scope & Boundary Box
• In-Scope (Phase 1 Commitments) vs. Out-of-Scope (Future Phases)

Slide 4: Technical Architecture & Key Integrations
• High-level component topology, third-party API dependencies

Slide 5: Milestone Gateway & Phased Timeline
• Phase 0: Discovery & Architecture Sign-Off (Weeks 1-2)
• Phase 1: MVP Feature Implementation (Weeks 3-8)
• Phase 2: Security Audit & Load Testing (Weeks 9-10)
• Phase 3: Production Rollout & Pilot Launch (Week 11)

Slide 6: Team Roles & Governance (RACI Matrix)
• Responsible, Accountable, Consulted, Informed owners

Slide 7: Risks, Dependencies & Mitigation Pathways
• Critical path blockers and pre-identified mitigations

Slide 8: Immediate Next Steps & Communication Cadence
• Sprint zero rituals, Slack channels, weekly status sync schedule
```

## Template contract

This package is an authoring blueprint and sample brief, not a pre-rendered Office file. Read `references/blueprint.md` and `examples/sample_brief.md`, then load the target format skill before generation. Treat sample content as illustrative; never present it as user data.

Use the user's facts, preserve missing values as clearly marked placeholders, and verify all financial units, dates, formulas, and citations. Render and inspect final Office/PDF output; a text outline is insufficient. Deliver the final requested file separately from QA previews.
