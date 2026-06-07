---
name: research-report
description: Compile supplied or retrieved evidence into a cited report with source attribution, conflicting findings, and clear limitations.
agents: [cowork]
runtime: none
allowed-tools: [read_file, write_file, edit_file]
---

# Multi-Source Cited Research Report Compilation Skill


## Workflow

1. Define the question and audience; use deep-research when primary evidence still needs to be gathered.
2. Read tasks/report_compilation.md. Trace factual claims to actual sources; record dates and distinguish evidence from inference.
3. Organize findings around the decision, expose conflicts and gaps, and verify all citations. Use a format skill for an exported report.

## 2. Package Structure
- `tasks/report_compilation.md`: Primary step-by-step task playbook.
- `references/`: Supporting rubrics, schemas, and specifications.
