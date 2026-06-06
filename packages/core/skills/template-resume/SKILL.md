---
name: template-resume
description: Institutional blueprint and authoring framework for Executive & Senior Technical Resume (ATS-Optimized). Use when asked to generate, structure, or format a Executive & Senior Technical Resume (ATS-Optimized). Delegates file building to the docx engine.
agents: [cowork, coding]
runtime: none
allowed-tools: [read_file, write_file, edit_file]
---

# Executive & Senior Technical Resume (ATS-Optimized) Skill

This template skill provides the structural blueprint, quantitative KPIs, and section hierarchies for authoring an institutional-grade Executive & Senior Technical Resume (ATS-Optimized).

---

## 1. Domain Blueprint & Section Hierarchy
This skill defines **what** content, metrics, and narrative flow to produce. All sections and requirements are detailed in `references/blueprint.md`.

## 2. Execution Workflow
1. Ingest requirements and quantitative inputs from the user.
2. Draft the complete structural blueprint following `tasks/author.md`.
3. Delegate physical file generation to the `docx` engine skill.
4. Verify output artifacts using the `docx` verification scripts.

---

## 3. Package Structure
- `references/blueprint.md`: Full institutional outline, required tables, and metrics.
- `tasks/author.md`: Step-by-step authoring guide.
- `examples/sample_brief.md`: Annotated example structure.
