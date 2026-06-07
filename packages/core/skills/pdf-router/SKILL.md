---
name: pdf-router
description: Intelligent routing for PDF workflows. Routes between digital text/table extraction (pdfplumber/pypdf), programmatic generation (ReportLab), and scanned image OCR (Tesseract). Use when classifying incoming PDF tasks.
agents: [cowork, coding]
runtime: none
allowed-tools: [read_file, write_file]
---

# PDF Engine Router & Capability Matrix

Evaluates PDF deliverables and routes them to the correct underlying toolchain based on whether the document is digital-native, scanned, or requiring programmatic generation.

---

## 1. Engine Capability & Decision Tree

```mermaid
flowchart TD
    Req[Incoming PDF Task] --> Type{Task Type?}
    Type -->|Generate new document| RL["ReportLab (Programmatic vector PDF)<br/>• Pixel-perfect multi-page tables<br/>• Custom headers/footers"]
    Type -->|Extract data| Nature{PDF Nature?}
    Nature -->|Digital text-native| PL["pdfplumber / pypdf<br/>• Lossless text extraction<br/>• Tabular data to CSV/JSON"]
    Nature -->|Scanned / Rasterized| OCR["ocr-vision (Tesseract)<br/>• 300 DPI pre-processing<br/>• Deskewing & Binarization"]
    Type -->|Merge, Split, Fill Form| PY["pypdf<br/>• AcroForm field population<br/>• Page slicing & merging"]
```

---

## 2. Handoff Protocol
- If generating a PDF report, load `pdf`, then call `read_skill_resource` with name="pdf" and path="tasks/generate_reportlab.md".
- If parsing an invoice or receipt, route to `invoice-extractor` or `pdf`, then call `read_skill_resource` with name="pdf" and path="tasks/extract_text_tables.md".
