# FFmpeg Codec & Video Troubleshooting Guide

- **Faststart for Web**: Always pass `-movflags +faststart` so MP4 files stream immediately in browsers.
- **Audio Out of Sync**: Use `-async 1` or re-encode audio using `-c:a aac`.
- **Pixel Format Incompatibility**: Ensure `-pix_fmt yuv420p` is set for broad player compatibility.

## Common FFmpeg Codec & Container Gotchas

### 1. QuickTime / Safari Incompatible MP4
- Symptoms: Audio plays but video shows a black screen in Safari and QuickTime player.
- Root Cause: Default H.264 profile outputted high 4:4:4 or 10-bit color.
- Fix: Force standard 8-bit YUV 4:2:0 planar chroma:
  ```bash
  ffmpeg -i input.mov -c:v libx264 -pix_fmt yuv420p output.mp4
  ```

### 2. Audio-Video Desynchronization on Cuts
- Symptoms: Audio drifts progressively ahead or behind video when seeking.
- Root Cause: Variable frame rate (VFR) or dropped timestamps in source file.
- Fix: Force constant frame rate (CFR) and timestamp regeneration:
  ```bash
  ffmpeg -i input.mp4 -vsync cfr -r 30 -c:v libx264 -c:a aac output.mp4
  ```
