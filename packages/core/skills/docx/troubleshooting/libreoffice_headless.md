# Troubleshooting: Headless LibreOffice Rendering Failures

## Common Symptoms & Solutions

### 1. `error : Unknown IO error` or Permission Denied
- **Root Cause**: LibreOffice tries to lock `/tmp` or write user profiles to `$HOME/.config/libreoffice`. In sandboxed container environments without a writable `$HOME`, it crashes.
- **Fix**: Run with isolated user profile parameter:
  ```bash
  soffice -env:UserInstallation=file:///tmp/lo_profile --headless --convert-to pdf input.docx
  ```

### 2. Missing Glyphs, Broken Characters (Tofu boxes)
- **Root Cause**: Requested font (e.g. Aptos, Segoe UI, custom branding) is not installed in the Linux/container font cache.
- **Fix**: Fallback to standard core fonts: Liberation Sans, Liberation Serif, DejaVu Sans, or Times New Roman.

### 3. Header/Footer Spacing Drift
- **Root Cause**: Header and footer margins colliding with main section margins.
- **Fix**: Ensure `top_margin` is strictly larger than `header_distance` (e.g., `top_margin = 1.0 inch`, `header_distance = 0.5 inch`).

