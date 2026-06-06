---
name: template-pitch-deck-investor
description: Institutional blueprint and authoring framework for Institutional Seed/Series A Pitch Deck (10-Slide Standard). Use when asked to generate, structure, or format a Institutional Seed/Series A Pitch Deck (10-Slide Standard). Delegates file building to the pptx engine.
agents: [cowork, coding]
runtime: none
allowed-tools: [read_file, write_file, edit_file]
---

# Institutional Seed/Series A Pitch Deck (10-Slide Standard) Skill

This template skill provides the structural blueprint, quantitative KPIs, and section hierarchies for authoring an institutional-grade Institutional Seed/Series A Pitch Deck (10-Slide Standard).

---

## 1. Domain Blueprint & Section Hierarchy
This skill defines **what** content, metrics, and narrative flow to produce. All sections and requirements are detailed in `references/blueprint.md`.

## 2. Execution Workflow
1. Ingest requirements and quantitative inputs from the user.
2. Draft the complete structural blueprint following `tasks/author.md`.
3. Delegate physical file generation to the `pptx` engine skill.
4. Verify output artifacts using the `pptx` verification scripts.

---

## 3. Package Structure
- `references/blueprint.md`: Full institutional outline, required tables, and metrics.
- `tasks/author.md`: Step-by-step authoring guide.
- `examples/sample_brief.md`: Annotated example structure.
