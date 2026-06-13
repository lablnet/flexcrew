---
name: screenshot
description: Capture and annotate browser or viewport screenshots using available capture tools. Use when the user requests visual evidence, a screenshot, a cropped region, or UI inspection.
agents: [coding]
runtime: none
allowed-tools: [read_file, write_file, edit_file]
---

# Screen & Window Viewport Capture and Annotation Skill


## Workflow

1. Identify the actual page/window and capture surface supported by the available tool. Do not claim OS-wide capture when only a browser is available.
2. Capture fresh evidence after navigation or resizing; crop or annotate only when requested and keep an unmodified original.
3. Read tasks/capture_crop.md. Verify dimensions and visibility; report unsupported capture surfaces plainly.

## 2. Package Structure
- `tasks/capture_crop.md`: Primary step-by-step task playbook.
- `references/`: Supporting rubrics, schemas, and specifications.
