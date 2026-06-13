---
name: audio-video
description: Inspect, transcode, trim, extract audio, generate thumbnails, and burn subtitles for media files using ffmpeg inside the VM. Use when asked to convert video/audio formats, compress media for web delivery, extract audio tracks, generate video contact sheets, or inspect codec streams.
agents: [cowork, coding]
runtime: python
requires: [ffmpeg]
allowed-tools: [read_file, write_file, edit_file, run_skill_script]
---

# Audio & Video Media Processing Skill

This skill provides workflows for audio and video media operations using `ffmpeg` and `ffprobe` inside the sandboxed VM environment.

---

## 1. Core Operating Principles

1. **Stream Copying over Re-encoding**:
   - When trimming or changing containers (e.g. MKV to MP4), always attempt stream copying first (`-c copy`) to achieve instantaneous processing with zero generational quality loss.
2. **Web Delivery Optimization**:
   - Always place the MP4 moov atom at the front of the file (`-movflags +faststart`) so web browsers can stream immediately without downloading the full video.
   - Use H.264 (`libx264`) with AAC audio for universal mobile/desktop browser compatibility.
3. **Quality & Bitrate Control**:
   - Use Constant Rate Factor (`-crf 23` for standard web, `-crf 18` for visually lossless) rather than arbitrary fixed bitrates.
   - Apply audio loudness normalization (`-af loudnorm`) to comply with streaming broadcast standards (EBU R128 / -14 LUFS).

---

## 2. Common CLI Invocations (via run_skill_script)

```bash
# 1) Universal Web Transcode (H.264 + AAC + Faststart)
ffmpeg -i input.mov -c:v libx264 -crf 23 -preset medium -c:a aac -b:a 128k -movflags +faststart output.mp4

# 2) Extract High-Quality MP3 / WAV from Video
ffmpeg -i video.mp4 -vn -c:a libmp3lame -q:a 2 audio.mp3

# 3) Lossless Trim (Cut from 00:01:30 to 00:03:00)
ffmpeg -ss 00:01:30 -to 00:03:00 -i input.mp4 -c copy trimmed.mp4

# 4) Generate Video Contact Sheet / Thumbnail Grid
ffmpeg -i input.mp4 -vf "select='not(mod(n\,100))',scale=320:-1,tile=3x3" -frames:v 1 contact_sheet.png
```

---

## 3. Package Structure
- `tasks/media_transcode.md`: Step-by-step media pipeline guidelines.
- `troubleshooting/ffmpeg_codecs.md`: Hardware acceleration flags, pixel format gotchas, and audio sync troubleshooting.
