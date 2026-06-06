# PDF Task Playbook: Text & Table Extraction

Guides extracting tabular data and clean layout text from PDF documents using `pypdf`, `pdfplumber`, or `poppler`.

## Procedure
1. **Evaluate PDF Nature**:
   - Text-native PDF: Use `pdfplumber` or `pypdf` for fast, lossless digital extraction.
   - Scanned PDF (rasterized images): Route to `ocr-vision` skill for Tesseract OCR pipeline.
2. **Table Extraction with `pdfplumber`**:
   - Extract tables with `page.extract_tables()` or custom explicit vertical/horizontal table borders.
   - Clean whitespace, strip trailing newlines, and convert into structured Pandas DataFrame or CSV.

## PDF Tabular Extraction Best Practices
- Use `pdfplumber.extract_tables()` with explicit horizontal and vertical table strategies.
- Clean up multi-line merged cells by concatenating wrapped strings with spaces.
- Export extracted data into clean Pandas DataFrames or JSON records.
