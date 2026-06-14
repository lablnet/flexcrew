# Markdown to DOCX/PDF Conversion Playbook

1. **Parse Markdown AST**: Inspect markdown headings, lists, tables, and blockquotes.
2. **Theme Application**: Apply brand colors, typography tokens, and header styles.
3. **Export Deliverable**: Convert via Pandoc or Python-docx into formatted Word and PDF deliverables.

## Markdown to DOCX/PDF Conversion Pipeline

### Step 1: AST Normalization
- Ensure Markdown headings follow true semantic hierarchy (`#` -> `##` -> `###`).
- Format code blocks with explicit language identifiers for syntax highlighting.

### Step 2: Style & Template Binding
- Bind corporate Word reference template (`reference.docx`) defining standard fonts and margins.
- Set table cell padding to 6pt top/bottom, 8pt left/right with subtle border styling.

### Step 3: Render & Visual QA
- Convert to PDF or DOCX using Pandoc or Python scripting in the VM.
- Inspect preview images to ensure code blocks and tables do not overflow margins.
