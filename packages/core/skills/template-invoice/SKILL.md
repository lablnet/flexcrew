---
name: template-invoice
description: Institutional blueprint and authoring framework for Commercial Tax Invoice & Billing Statement. Use when asked to generate, structure, or format a Commercial Tax Invoice & Billing Statement. Delegates file building to the docx engine.
agents: [cowork, coding]
runtime: none
allowed-tools: [read_file, write_file, edit_file]
---

# Commercial Tax Invoice & Billing Statement Skill

This template skill provides the structural blueprint, quantitative KPIs, and section hierarchies for authoring an institutional-grade Commercial Tax Invoice & Billing Statement.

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

## Template contract

This package is an authoring blueprint and sample brief, not a pre-rendered Office file. Read `references/blueprint.md` and `examples/sample_brief.md`, then load the target format skill before generation. Treat sample content as illustrative; never present it as user data.

Use the user's facts, preserve missing values as clearly marked placeholders, and verify all financial units, dates, formulas, and citations. Render and inspect final Office/PDF output; a text outline is insufficient. Deliver the final requested file separately from QA previews.

## Bundled starter generator

This package also includes an executable starter, not a complete pre-rendered design. Read `assets/sample_input.json` for the input schema; its values are illustrative. Write a separate JSON file containing the user's actual data, then call:

```text
run_skill_script name="template-invoice" script="scripts/create_template.py" args=["--input", "brief.json"]
```

The generator writes the requested Office format to `$FLEXCREW_OUTPUT_DIR`. Load the format skill to render and inspect every page. For XLSX, recalculate and audit first; openpyxl does not evaluate formulas. Extend the starter using the blueprint when the request needs additional sections or styling.
