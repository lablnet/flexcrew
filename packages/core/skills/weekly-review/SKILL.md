---
name: weekly-review
description: Summarize supplied weekly work, identify unfinished commitments, and produce a prioritized plan for the next week.
agents: [cowork]
runtime: none
allowed-tools: [read_file, write_file, edit_file]
---

# Weekly Review & Retrospective Planning Skill


## Workflow

1. Use only supplied notes or actually accessible records; distinguish completed work from plans.
2. Read tasks/retro_planning.md. Identify blockers, missed commitments, lessons, and realistic next actions.
3. Give each priority an owner and next step when known. Do not invent activity or automatically schedule tasks.

## 2. Package Structure
- `tasks/retro_planning.md`: Primary step-by-step task playbook.
- `references/`: Supporting rubrics, schemas, and specifications.
