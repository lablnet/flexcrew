# Troubleshooting: Slide Layout Distortion & Font Misalignment

## 1. 16:9 vs 4:3 Aspect Ratio Collision
- **Issue**: Content designed for 4:3 appears squished or cut off when pasted into 16:9 widescreen masters.
- **Remediation**: Explicitly set slide width (`13.333 inches`) and height (`7.5 inches`) upon presentation creation.

## 2. Text Box Overflow & Word Wrapping
- **Issue**: Long headlines wrap onto multiple lines, colliding with subtitle or card boxes below.
- **Remediation**: Set `word_wrap = True` and configure bounding box margin padding (0.1 inch).


## Common PowerPoint Layout Issues & Solutions
- **Text Box Overflow**: Set `text_frame.word_wrap = True` and add 20% vertical height buffer.
- **Missing Fonts**: Use universal fallback fonts (Arial, Calibri, Trebuchet MS) in VM environments.
