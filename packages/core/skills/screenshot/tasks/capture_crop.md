# Screenshot Capture & Annotation Playbook

1. **Viewport Setup**: Set standard viewport dimensions (1280x800).
2. **Capture**: Capture full-page or element-specific screenshots.
3. **Highlight**: Add bounding boxes or arrows to highlight focal verification points.

## Viewport Capture & Visual Evidence Playbook

### Step 1: Viewport Standardization
- Set browser or screen capture resolution to standard desktop: 1280x800 or 1920x1080.
- Ensure page has loaded completely (`networkidle`) before capturing.

### Step 2: Cropping & Focal Area Isolation
- If verifying a specific component (e.g. navigation bar, modal), crop directly to the component bounding box.
- Add annotations (colored bounding boxes, arrows) to highlight verification points.

### Step 3: Image Delivery
- Save as clean 24-bit PNG in `$FLEXCREW_OUTPUT_DIR` and return artifact reference to user.
