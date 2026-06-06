# Scanned Document OCR Pipeline Playbook

1. **Preprocessing**: Rescale image to 300 DPI, convert to grayscale, apply Otsu's binarization.
2. **OCR Execution**: Run Tesseract engine with appropriate page segmentation mode (`--psm 6` for uniform text).
3. **Post-Processing**: Correct common OCR character substitutions (`0` vs `O`, `1` vs `l`).

## Scanned Document OCR Pipeline Workflow

### Step 1: Image Enhancement
- Convert input image to grayscale using Pillow: `img.convert('L')`.
- Rescale to 300 DPI to optimize character edge detection.
- Apply adaptive thresholding to remove background paper grain.

### Step 2: Tesseract Execution & Orientation
- Detect script orientation using Tesseract OSD (Orientation and Script Detection).
- Run OCR with appropriate language pack (e.g. `eng`, `spa`, `fra`).

### Step 3: Post-Processing & Validation
- Run regex validation on dates, monetary amounts, and IDs.
- Flag low-confidence words (confidence score < 75%) for human review.
