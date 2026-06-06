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
