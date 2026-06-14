# Media Transcoding & Audio Extraction Playbook

## Task 1: Video Compression for Slack / Discord / Web
When compressing large screen recordings or screencasts under 25MB:
1. Target resolution: 1080p or 720p (`-vf scale=-2:720`).
2. Two-pass or single-pass CRF 28:
   ```bash
   ffmpeg -i input.mp4 -vf "scale=-2:720" -c:v libx264 -crf 28 -preset slow -c:a aac -b:a 96k -movflags +faststart compressed.mp4
   ```

## Task 2: Subtitle Burning (Hardsubbing)
```bash
ffmpeg -i input.mp4 -vf "subtitles=subtitles.srt:force_style='FontSize=16,PrimaryColour=&H00FFFFFF,Outline=1'" -c:v libx264 -crf 22 -c:a copy output_subbed.mp4
```

## Task 3: Extracting Still Frames for QA Verification
```bash
ffmpeg -i input.mp4 -vf "fps=1" frames/frame_%04d.png
```
