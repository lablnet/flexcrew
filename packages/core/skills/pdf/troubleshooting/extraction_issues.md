# Troubleshooting: PDF Extraction & Encoding Failures

## 1. Scanned Image PDFs (Empty Text Extraction)
- **Issue**: Extracted text string is empty or whitespace only because pages are raster images without an OCR text layer.
- **Remediation**: Run OCR pre-processing with Tesseract / pdfplumber image inspection.

## 2. Ligatures and Font Encoding (`fi`, `fl`, `ffi`)
- **Issue**: Words like "financial" extract as "nancial" or contain garbled Unicode symbols due to custom font character maps.
- **Remediation**: Normalize unicode character points (`unicodedata.normalize('NFKD', text)`).


## PDF Extraction Troubleshooting
- If extracted text appears out of order, sort words by vertical (`top`) then horizontal (`x0`) coordinates.
- For non-searchable raster images, route directly to `ocr-vision`.
