---
name: template-project-tracker
description: Build a multi-phase project milestone delivery tracker spreadsheet with owner RACI assignments, Gantt-style progress timelines, and risk flags.
agents: [cowork, coding]
runtime: python
requires: [openpyxl]
---

# Project Milestone Delivery Tracker Skill

Track complex cross-functional software and operations delivery milestones in Excel.

## Required Worksheet Columns
`[WBS_ID]` | `[Milestone / Task Name]` | `[Category]` | `[Owner]` | `[Status]` | `[Priority]` | `[Start_Date]` | `[Due_Date]` | `[%_Complete]` | `[Risk_Flag]` | `[Dependencies]`

### Status Standard Values
- `Not Started` (Grey)
- `In Progress` (Blue)
- `Blocked` (Red)
- `Complete` (Green)

## Template contract

This package is an authoring blueprint and sample brief, not a pre-rendered Office file. Read `references/blueprint.md` and `examples/sample_brief.md`, then load the target format skill before generation. Treat sample content as illustrative; never present it as user data.

Use the user's facts, preserve missing values as clearly marked placeholders, and verify all financial units, dates, formulas, and citations. Render and inspect final Office/PDF output; a text outline is insufficient. Deliver the final requested file separately from QA previews.

## Bundled starter generator

This package also includes an executable starter, not a complete pre-rendered design. Read `assets/sample_input.json` for the input schema; its values are illustrative. Write a separate JSON file containing the user's actual data, then call:

```text
run_skill_script name="template-project-tracker" script="scripts/create_template.py" args=["--input", "brief.json"]
```

The generator writes the requested Office format to `$FLEXCREW_OUTPUT_DIR`. Load the format skill to render and inspect every page. For XLSX, recalculate and audit first; openpyxl does not evaluate formulas. Extend the starter using the blueprint when the request needs additional sections or styling.
