---
name: pdf
description: Robust PDF text/table extraction (pdfplumber, pypdf), programmatic generation with ReportLab, form-filling, page merging/splitting, redaction, and rendering page previews in the VM. Use when extracting tabular data from PDFs, filling PDF forms, generating vector PDF reports, or splitting/merging documents.
agents: [cowork, coding, chat]
runtime: python
requires: [pypdf, pdfplumber, reportlab]
allowed-tools: [read_file, write_file, edit_file, run_skill_script]
---

# PDF Processing & Programmatic Generation Skill

Provides an institutional-grade toolkit for extracting tabular data, filling AcroForms, assembling multi-page documents, and programmatically generating publication-quality vector PDFs.

---

## 1. Operating Disciplines

1. **Extraction vs OCR Routing**:
   - For text-native digital PDFs, use `pdfplumber` to extract tables into structured DataFrames or CSVs.
   - For scanned / rasterized PDFs, route to `ocr-vision` (Tesseract at 300 DPI).
2. **Programmatic Generation via ReportLab Platypus**:
   - Use `SimpleDocTemplate` with explicit page size (Letter or A4) and 0.5-0.75in margins.
   - Build custom styles using `ParagraphStyle` inheriting from `getSampleStyleSheet()`.
   - Never compute manual X/Y canvas coordinates for multi-page documents; use flowables (`Paragraph`, `Spacer`, `Table`, `KeepTogether`).
3. **Visual Verification**:
   - Run `render_pdf.py` to produce `page-<N>.png` preview images in `$FLEXCREW_OUTPUT_DIR` to visually inspect formatting and page breaks.

---

## 2. Package Structure
- `tasks/extract_text_tables.md`: Tabular data extraction workflow.
- `tasks/form_filling.md`: AcroForm field inspection and programmatic filling.
- `tasks/generate_reportlab.md`: Platypus layout and table styling guide.
- `troubleshooting/corrupted_pdf.md`: Stream recovery and encryption workarounds.
- `scripts/extract_pdf.py`: CLI extraction tool for text and tables.
- `scripts/render_pdf.py`: PDF page preview image renderer.

## Execution and verification contract

- These instructions do not grant tools. In Chat/Design, read instructions and request a supported specialist for file generation. Finance and DataHub retain their dedicated tools.
- Run bundled scripts through `run_skill_script`. Per-script Python packages and system binaries are declared in `scripts/requirements.json` and checked inside the VM before execution.
- Office rendering requires LibreOffice (`libreoffice` or `soffice`); page rasterization requires either Poppler (`pdftoppm`) or the PyMuPDF Python package. Install these in the VM image, never silently on the host.
- `render_pdf.py` writes `page-<N>.png`; Office renderers accept `--emit_pdf` to retain the source-named converted PDF. A text outline is not visual verification.
- Generated files written to `$FLEXCREW_OUTPUT_DIR` are published in the successful run's artifact manifest. Rendering runs are labelled QA previews; final files must be distinguished from these intermediates.
- A missing dependency, failed conversion, or missing expected file is a failure. Report the blocker and never claim successful visual verification without inspecting the PNGs.
