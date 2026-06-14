# Task: Create and Edit DOCX Documents

## Authoring Golden Rules
1. **Margins**: Set standard 1-inch margins (72pt / 1440 twips) across all sections unless requested otherwise.
2. **Typography**: Pair a distinct display header font (e.g. Arial or Georgia) with a highly legible body font (e.g. Calibri, 11pt, 1.15 line spacing, 6pt after paragraph).
3. **Hierarchy**: Always use native Word styles (`Heading 1`, `Heading 2`, `Heading 3`, `Title`, `Subtitle`) rather than manually bolding normal text.
4. **Tables**:
   - Explicit column widths.
   - Header row formatted with distinct background fill and bold text.
   - Header row marked with `w:tblHeader` so it repeats cleanly across page breaks.
   - Cell padding top/bottom (at least 6pt) and left/right (at least 8pt).

## Code Pattern (python-docx)
```python
from docx import Document
from docx.shared import Inches, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH

doc = Document()

# Set Margins
for section in doc.sections:
    section.top_margin = Inches(1)
    section.bottom_margin = Inches(1)
    section.left_margin = Inches(1)
    section.right_margin = Inches(1)

# Add Title & Subtitle
title = doc.add_paragraph('Executive Strategy Proposal', style='Title')
subtitle = doc.add_paragraph('Prepared for Leadership Review • 2026', style='Subtitle')

# Add Content
h1 = doc.add_heading('1. Executive Summary', level=1)
p = doc.add_paragraph('This document outlines strategic initiatives and milestones...')
```

