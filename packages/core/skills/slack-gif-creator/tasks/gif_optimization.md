# Slack Animated GIF Optimization Playbook

1. **Frame Rate Control**: Limit animated GIFs to 15-20 FPS to reduce file size.
2. **Palette Quantization**: Quantize colors to a 128-color or 64-color adaptive palette.
3. **File Size Ceilings**: Ensure animations stay under Slack file upload limits (< 5MB; < 1MB for emoji).

## Slack Animated GIF Optimization Playbook

### Step 1: Dimensions & Frame Rate
- For custom emoji: Scale to 128x128px, limit to 20-30 frames, keep file size < 128KB.
- For inline clips: Scale to 480x480px max, limit frame rate to 15 FPS.

### Step 2: Color Palette Optimization
- Use adaptive palette reduction to quantize colors to 128 or 64 colors using Pillow.
- Apply Floyd-Steinberg dithering to maintain smooth gradients without banding.

### Step 3: Compression & Export
- Save with Pillow `optimize=True` to strip redundant metadata.
