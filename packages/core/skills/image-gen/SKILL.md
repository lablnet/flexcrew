---
name: image-gen
description: Formulate high-precision visual prompts, style descriptors, lighting parameters, and aspect ratio controls for AI image generation tools. Use when generating creative marketing assets, blog headers, concept illustrations, or product mockups.
agents: [design, chat]
runtime: none
allowed-tools: [read_file, write_file]
---

# Visual Prompt Engineering & Image Generation Skill

Governs the formulation of photographic, isometric, and vector prompts for image generation engines.

---

## 1. Prompt Architecture

Construct prompts using the 5-layer visual hierarchy:
1. **Subject**: Core focal object or character with exact physical attributes.
2. **Environment & Context**: Setting, background depth, atmospheric details.
3. **Lighting & Palette**: Directional light (golden hour, rim lighting, neon ambient), color tones.
4. **Medium & Camera**: 35mm lens, f/1.8 aperture, octane render, or clean vector illustration.
5. **Aspect Ratio & Composition**: 16:9 banner, 1:1 avatar, rule of thirds, negative space.

---

## 2. Package Structure
- `tasks/prompt_engineering.md`: Step-by-step prompt formulation.
- `references/aspect_ratios_styles.md`: Aspect ratio tokens and style keywords.

## Scope and routing

This package is a prompt-writing guide, not an image generation engine. Use a connected image-generation capability only when actually available. Otherwise deliver the prompt and explain that no image was generated; never substitute a filename or placeholder for an image.
