---
name: render-and-verify
description: Verify generated documents, slides, PDFs, and spreadsheets by rendering pages, inspecting layout, and iterating on defects.
agents: [cowork]
runtime: none
allowed-tools: [read_file, write_file, edit_file]
---

# Generic Visual Render & Verification Inspection Loop Skill


## Workflow

1. Load the target format skill and run its actual renderer; read tasks/verification_loop.md.
2. Inspect every generated page for clipping, overflow, missing fonts, broken tables, and illegible contrast.
3. Correct the source and render again. Missing rendering capability is a blocker, not a successful text-only substitute.

## 2. Package Structure
- `tasks/verification_loop.md`: Primary step-by-step task playbook.
- `references/`: Supporting rubrics, schemas, and specifications.
