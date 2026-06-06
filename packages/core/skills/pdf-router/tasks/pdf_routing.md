# PDF Engine Selection Workflow

1. Programmatic creation -> ReportLab Platypus.
2. Digital extraction -> pdfplumber / pypdf.
3. Scanned extraction -> ocr-vision (Tesseract).

## PDF Toolchain Decision Matrix
- Extract tables from digital PDF -> `pdf` with `pdfplumber`.
- Generate multi-page report from scratch -> `pdf` with `reportlab`.
- Parse receipt or scanned image -> `ocr-vision` with Tesseract.
- Slice, merge, or fill forms -> `pdf` with `pypdf`.

### Verification Criteria
- If file size is under 5MB and digital-native, extract directly with `pdfplumber`.
- If file contains image scans or photos, route to `ocr-vision`.
