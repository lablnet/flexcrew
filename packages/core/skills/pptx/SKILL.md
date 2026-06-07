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


## Execution and verification contract

- These instructions do not grant tools. In Chat/Design, read instructions and request a supported specialist for file generation. Finance and DataHub retain their dedicated tools.
- Run bundled scripts through `run_skill_script`. Per-script Python packages and system binaries are declared in `scripts/requirements.json` and checked inside the VM before execution.
- Office rendering requires LibreOffice (`libreoffice` or `soffice`); page rasterization requires either Poppler (`pdftoppm`) or the PyMuPDF Python package. Install these in the VM image, never silently on the host.
- `render_pptx.py` writes `page-<N>.png`; Office renderers accept `--emit_pdf` to retain the source-named converted PDF. A text outline is not visual verification.
- Generated files written to `$FLEXCREW_OUTPUT_DIR` are published in the successful run's artifact manifest. Rendering runs are labelled QA previews; final files must be distinguished from these intermediates.
- A missing dependency, failed conversion, or missing expected file is a failure. Report the blocker and never claim successful visual verification without inspecting the PNGs.
