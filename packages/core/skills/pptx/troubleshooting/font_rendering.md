# PPTX Troubleshooting: Font Substitution & Line Wrap

When presentations are rendered in headless Linux/VM environments, custom corporate fonts (e.g., SF Pro, Helvetica Neue) may fallback to Liberation Sans or DejaVu Sans, causing unexpected line wrapping.

## Prevention & Remediation
1. Always compute text box bounds generously: allow at least 25% extra vertical height.
2. Set word wrap explicitly:
   ```python
   tf = shape.text_frame
   tf.word_wrap = True
   ```
3. Use universally supported fallback fonts: Arial, Calibri, Trebuchet MS.
