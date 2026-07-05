export const UPDATE_DESIGN_CANVAS_TOOL_DESCRIPTION = `
Add, update, or remove layers on the design canvas (Figma-like layer model).

## Layer types
- \`frame\` — container that clips and groups children (like a Figma Frame). Use for pages, sections, cards, modals. Children set \`parentId\` to this frame's id and use coordinates relative to the frame's top-left.
- \`group\` — logical group, does not clip. Children use \`parentId\` and are relative to the group origin.
- \`rectangle\` — shape / background block
- \`ellipse\` — circle or oval
- \`text\` — any text label, heading, paragraph
- \`image\` — raster image via \`imageSrc\`
- \`button\` — interactive button (set \`fill\`, \`color\`, \`text\`, \`borderRadius\`)
- \`input\` — text field / form input
- \`card\` — elevated surface card
- \`navbar\` — top navigation bar
- \`line\` / \`divider\` — horizontal or vertical separator
- \`icon\` — icon placeholder

## Nesting (Figma-style)
Always structure designs with frames and groups:
1. Create a parent \`frame\` first (e.g. id: "page", full artboard size or section size).
2. Add children with \`parentId: "page"\` — their \`x\`/\`y\` are relative to the frame's top-left.
3. Nest further: a card frame inside the page frame, with text/button children inside that card.

Example hierarchy for a login page:
- frame "page" (0,0 1440×900, fill:#ffffff)
  - frame "card" (parentId:"page", x:520 y:200 w:400 h:480, fill:#fff, shadow, borderRadius:16)
    - text "title" (parentId:"card", x:40 y:40)
    - input "email" (parentId:"card", x:40 y:110)
    - input "password" (parentId:"card", x:40 y:180)
    - button "login" (parentId:"card", x:40 y:260)

## Design quality rules
- Use **light backgrounds** (#f5f5f5, #fff, #f0f4ff) for modern web UIs unless dark theme is explicitly requested.
- Use **real brand colors** when recreating known products (Facebook: #1877f2, Google: #4285f4, etc.)
- Use **Inter** or **system-ui** as default font. Set \`fontFamily\`, \`fontSize\`, \`fontWeight\`, \`color\` on every text element.
- Headings: fontSize 28–48, fontWeight 700. Body: fontSize 14–16, fontWeight 400. Labels: fontSize 11–13, fontWeight 500.
- Inputs: fill:#f0f2f5 or #fff, stroke:#dddfe2, borderRadius:6, height:52, padding:16.
- Buttons: full width inside cards, borderRadius:6, height:48, proper brand fill color.
- Add realistic placeholder text and labels — no "Lorem ipsum" unless asked.
- Give every element a descriptive \`name\` for the layers panel.
- Set \`zIndex\` to control stacking (background=0, content=10, overlays=100).

## Spacing and collisions
- Text wraps: a text layer needs lines × fontSize × 1.4 px of height. The tool grows undersized text boxes for you and then reports collisions, so always read the [LAYOUT PROBLEMS] block in the result and fix every ERROR.
- Stack with math (next.y = previous.y + previous.height + gap) or use \`auto_layout\` to re-flow a frame's children with a fixed gap.
- Mark deliberate overlaps (badges, decorative shapes) with \`allowOverlap: true\`.

## Prototype links, states and animation (add them by default)
- \`interactions\`: [{ trigger:'click', action:'navigate'|'back'|'open-url', targetArtboardId, url, transition:'slide-left'|'slide-right'|'slide-up'|'slide-down'|'dissolve'|'instant', durationMs }]
- \`hover\` / \`pressed\`: { fill, color, stroke, opacity, scale, translateY, shadow } overrides while hovered / pressed.
- \`animation\`: { preset: fade-in|slide-up|slide-down|slide-left|slide-right|scale-in|pop (play once) or pulse|float|bounce|spin|wiggle (loop), durationMs, delayMs, easing, iterations } or custom \`keyframes\` [{offset 0-100, opacity, x, y, scale, rotate}].
- \`start_artboard_id\` selects the prototype's first screen.

Always call read_design_canvas first to inspect current state. Canvas auto-saves.
`.trim();
