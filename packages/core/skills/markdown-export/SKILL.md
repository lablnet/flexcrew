---
name: markdown-export
description: Convert supplied Markdown into DOCX, PDF, or portable HTML while preserving headings, tables, links, and code blocks.
agents: [cowork]
runtime: none
allowed-tools: [read_file, write_file, edit_file]
---

# Markdown to Word/PDF/HTML Conversion with Themes Skill


## Workflow

1. Inspect source Markdown and choose the requested output format. Load docx/pdf or web-artifacts-builder as appropriate.
2. Read tasks/docx_conversion.md. Use an actually installed converter in the VM; report unsupported syntax and preserve the source.
3. Render and inspect the converted output; validate links and tables before returning the final file.

## 2. Package Structure
- `tasks/docx_conversion.md`: Primary step-by-step task playbook.
- `references/`: Supporting rubrics, schemas, and specifications.
