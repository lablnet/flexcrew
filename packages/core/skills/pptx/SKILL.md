---
name: pptx
description: Create, edit, and layout presentation slide decks (.pptx). Use when requested to make pitch decks, business reviews, or slide presentations.
agents: [cowork, coding, chat]
runtime: python
requires: [python-pptx]
---

# Presentation (.pptx) Skill

Generate modern, visual presentations using python-pptx in the VM bridge environment.

## Design Rules for Decks
1. **16:9 Widescreen standard**: Always prefer 16:9 aspect ratio unless explicitly requested otherwise.
2. **Visual Hierarchy**: Big clear titles, bold lead metrics/takeaways, sparse bullets (never write walls of text).
3. **Color Themes**: Stick to 2-3 colors: primary dominant brand, neutral dark/light background, and high-contrast accent.
4. **Speaker Notes**: Add rich context in notes to complement minimalist slide text.

## Helper Scripts
```bash
# Render presentation slides to thumbnail preview images
run_skill_script name="pptx" script="scripts/render_pptx.py" args=["deck.pptx"]
```

