---
name: output-accessibility-check
description: Audit document and slide deliverables for heading order, table structure, reading order, alt text, contrast, and keyboard or screen-reader usability.
agents: [coding]
runtime: none
allowed-tools: [read_file, write_file, edit_file]
---

# Document Deliverable Accessibility & Screen Reader Audit Skill


## Workflow

1. Read tasks/deliverable_audit.md and load the relevant file-format skill.
2. Inspect semantic structure as well as rendered pages; identify inaccessible tables, missing alt text, and unclear links.
3. Report concrete findings and verified fixes. Automated structural checks do not establish full accessibility conformance.

## 2. Package Structure
- `tasks/deliverable_audit.md`: Primary step-by-step task playbook.
- `references/`: Supporting rubrics, schemas, and specifications.
