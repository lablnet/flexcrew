# Slack Media Limitations

- Custom Emoji: Max 128x128px; file size < 128KB.
- Inline Reactions / Clips: Max 480x480px; file size < 5MB.

## Slack Media File Size Limits
- Custom Emoji: Max 128x128px; file size < 128KB.
- Inline Reactions / Clips: Max 480x480px; file size < 5MB.

### Optimization Rules
- Quantize to 64-128 colors to minimize GIF payload size.
- Maintain frame rates between 15 and 20 FPS for smooth playback without file bloat.
- Target < 128KB for custom Slack emoji and < 5MB for inline clips.
