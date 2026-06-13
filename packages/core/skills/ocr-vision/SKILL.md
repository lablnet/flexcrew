---
name: ocr-vision
description: Extract structured text, key-value pairs, and line items from scanned documents, receipts, invoices, and photos using Tesseract OCR and computer vision pre-processing in the VM. Use when digitizing physical documents or parsing non-searchable image PDFs.
agents: [cowork, coding, datahub]
runtime: python
requires: [pytesseract, pillow]
allowed-tools: [read_file, write_file, edit_file, run_skill_script]
---

# Optical Character Recognition (OCR) & Document Vision Skill

Guides the digital extraction and tabular reconstruction of text from scanned documents, photos, and rasterized PDFs.

---

## 1. Pre-Processing Pipeline

Raw scans frequently suffer from low resolution, skew, shadow, and compression artifacts. Always run image preprocessing before OCR:
1. **DPI Rescaling**: Scale images to 300 DPI baseline.
2. **Grayscale & Binarization**: Convert to grayscale and apply Otsu's adaptive thresholding to maximize black-text/white-background contrast.
3. **Deskewing**: Detect text baseline angle using Radon transform or Hough line transforms and rotate to zero degrees.

---

## 2. Package Structure
- `tasks/scanned_doc_ocr.md`: OCR processing playbook.
- `troubleshooting/tesseract_dpi.md`: Common OCR misrecognitions and font training tips.
