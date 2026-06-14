---
name: template-creator
description: Create reusable custom document, slide, or spreadsheet template skills from reference files, brand kits, or domain specifications.
agents: [cowork, coding]
---

# Template Creator Skill

Author and scaffold new, reusable artifact template skills that instruct agents on document layout, data schemas, and presentation styles.

## Workflow to Create a New Template Skill

1. **Analyze Reference Artifacts**:
   - Inspect the user's reference file (e.g. sample Word proposal, Excel budget, PowerPoint deck).
   - Identify recurring sections, styling rules, typography, and required tables/formulas.

2. **Scaffold the Skill Package**:
   - Create `.flexcrew/skills/template-<name>/SKILL.md` (project-local) or `~/.flexcrew/skills/template-<name>/SKILL.md` (user-global).
   - Add clear YAML frontmatter with trigger description and agent allowlists.

3. **Define the Standard Document Architecture**:
   - Provide concrete Markdown/XML/Code boilerplate showing every expected heading and table column.
   - Include explicit linkage to the underlying engine skill (`docx`, `xlsx`, `pptx`).
