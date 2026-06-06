# Tesseract OCR Accuracy & Resolution Troubleshooting

Common failure modes and tuning parameters for Tesseract OCR pipelines.

---

## 1. Resolution & DPI Thresholds
- **Optimal DPI**: 300 DPI is the sweet spot for Tesseract OCR.
- **Under-Resolution (< 150 DPI)**: Characters blur together, causing severe misrecognition (`e` recognized as `c`, `rn` as `m`).
  - *Fix*: Rescale image using bicubic interpolation before binarization:
    ```python
    img = img.resize((img.width * 2, img.height * 2), Image.Resampling.LANCZOS)
    ```

---

## 2. Page Segmentation Modes (`--psm`)
- `--psm 1`: Automatic page segmentation with Orientation and Script Detection (OSD). Best for complex multi-column scans.
- `--psm 6`: Assume a single uniform block of text. Best for cropped paragraph sections and clean book pages.
- `--psm 7`: Treat image as a single text line. Best for receipt line items or barcode/license plate crops.
- `--psm 11`: Sparse text. Find as much text as possible in no particular order. Best for receipts and flyers.
