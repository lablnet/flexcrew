---
name: canvas-design
description: Design publication-quality visual layouts, single-page infographics, corporate posters, and marketing banners using clean SVG and HTML Canvas. Use when asked to generate visual posters, conference flyers, process flow infographics, social cards, or design-system-aligned graphics.
agents: [design, coding]
runtime: none
allowed-tools: [read_file, write_file, edit_file]
---

# Canvas Design & Visual Composition Skill

This skill guides the composition of high-impact visual posters, single-page infographics, and marketing assets adhering to swiss graphic design and modern minimalist layout principles.

---

## 1. Compositional Principles

1. **Grid Systems & Modular Scaling**:
   - Establish an explicit 12-column or 8-column layout grid.
   - Use consistent modular margins (32px or 48px outer borders; 16px/24px gutters).
   - Maintain 40%+ intentional whitespace. Crowded posters dilute message impact.

2. **Typography Hierarchy**:
   - **Display Header**: 48pt - 72pt Bold. Maximum 6-8 words.
   - **Section Callout**: 20pt - 28pt Semibold.
   - **Body / Supporting Copy**: 14pt - 16pt Regular with 1.5x line height.
   - Limit font families to maximum 2: One primary geometric sans (Inter, Space Grotesk) and optionally one display serif or mono font for accents.

3. **Color Contrast & Focal Balance**:
   - 60-30-10 Rule: 60% dominant background, 30% structural secondary, 10% high-contrast accent for focal callouts.
   - Ensure all text passes WCAG AA contrast (4.5:1 minimum).

---

## 2. Package Structure
- `tasks/canvas_composition.md`: Step-by-step layout design workflow.
- `references/layout_geometry.md`: Visual layout geometry, golden ratio proportions, and SVG styling templates.
