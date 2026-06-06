# Theme & Palette Generation Playbook

1. **Brand Token Definition**: Establish Primary Brand, Secondary Neutral, and Accent colors.
2. **Contrast Calculation**: Verify that all text/background pairs meet WCAG AA (4.5:1) ratios.
3. **Token Export**: Export palette tokens to Tailwind CSS, CSS Variables, and DOCX/PPTX XML themes.

## Theme & Palette Generation Playbook

### Step 1: Base Palette Selection
- Establish dominant 60% neutral background (`#F8FAFC` or `#0F172A`).
- Select 30% structural secondary for cards, borders, and muted text.
- Select 10% high-contrast vibrant accent for buttons, active tabs, and primary metrics.

### Step 2: Contrast Ratio Verification
- Assert all text tokens achieve at least 4.5:1 contrast against adjacent background colors.
- Assert UI component boundaries achieve at least 3.0:1 contrast.

### Step 3: Token Export
- Export theme tokens as CSS custom properties and Tailwind color extensions.
