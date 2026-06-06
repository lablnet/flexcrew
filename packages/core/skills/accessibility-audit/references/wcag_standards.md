# WCAG 2.1 & 2.2 AA Technical Standards Reference

This document provides technical guidelines and compliance criteria for WCAG 2.1 and WCAG 2.2 Level AA conformance.

---

## 1. Conformance Levels

- **Level A (Basic Web Accessibility)**:
  - Minimum necessary accessibility requirements. Violations at this level create absolute blockers for users with disabilities (e.g. inability to reach a form button via keyboard, missing text alternatives for functional controls).
- **Level AA (Global Enterprise Standard)**:
  - Overcomes the most common and significant barriers for disabled users. This level is legally mandated across federal and commercial jurisdictions (ADA Title III, Section 508, EU EN 301 549, EAA).
- **Level AAA (Specialized Conformance)**:
  - Highest achievable standard, typically applied to dedicated educational or public health portals (requires 7:1 contrast, sign language interpretation, zero time limits).

---

## 2. Core Technical Requirements (Level AA)

### Principle 1: Perceivable
- **1.1.1 Non-text Content (Level A)**: Every `<img>`, `<svg>`, `<canvas>`, and audio asset must have an equivalent text alternative (`alt="Description"`, `<title>`, or `aria-label`). Purely decorative elements must be hidden (`aria-hidden="true"` or empty `alt=""`).
- **1.3.1 Info and Relationships (Level A)**: Visual structure must map directly to programmatic markup:
  - Headings must use semantic `<h1>`-`<h6>` tags reflecting logical document hierarchy.
  - Lists must use `<ul>`, `<ol>`, and `<li>`.
  - Data tables must use `<table>`, `<thead>`, `<th>` with explicit `scope="col"` or `scope="row"` attributes.
- **1.4.1 Use of Color (Level A)**: Color cannot be the sole visual vehicle for communicating state, errors, or selection. Always combine color with text labels, shapes, or distinct icons.
- **1.4.3 Contrast Minimum (Level AA)**:
  - Standard body text (< 18pt or < 14pt bold): minimum **4.5:1** contrast against background.
  - Large text (≥ 18pt regular or ≥ 14pt bold): minimum **3.0:1** contrast.
- **1.4.10 Reflow (Level AA)**: Page content must reflow without loss of information or functionality down to a CSS width of **320px** without requiring horizontal scrolling (except for data matrices and preformatted code blocks).
- **1.4.11 Non-text Contrast (Level AA)**: Visual boundaries of user interface components (input borders, active focus indicators, radio borders) and graphical objects must maintain at least **3.0:1** contrast against adjacent colors.

### Principle 2: Operable
- **2.1.1 Keyboard (Level A)**: All functional components and workflows must be operable using only standard keyboard inputs (`Tab`, `Shift+Tab`, `Enter`, `Spacebar`, Arrows, `Escape`).
- **2.1.2 No Keyboard Trap (Level A)**: If focus can be moved to a component via keyboard, it must be possible to navigate away without special keys or mouse clicks.
- **2.4.1 Bypass Blocks (Level A)**: A skip link (`<a href="#main-content">Skip to Main Content</a>`) must be provided as the very first focusable element to allow keyboard users to bypass repeated top navigation menus.
- **2.4.3 Focus Order (Level A)**: Focus sequence must strictly follow meaningful logical and visual reading order.
- **2.4.7 Focus Visible (Level AA)**: Any keyboard-focusable element must provide a highly visible focus indicator. Never suppress `:focus` or `:focus-visible` outlines without supplying an explicit high-contrast replacement ring.
- **2.5.8 Target Size Minimum (WCAG 2.2 Level AA)**: Interactive touch and click targets must be at least **24x24 CSS pixels**, or provide sufficient surrounding spacing so that a 24px diameter circle centered on the target does not intersect another target.

### Principle 3: Understandable
- **3.1.1 Language of Page (Level A)**: The root element must declare its base language attribute (e.g. `<html lang="en">`).
- **3.2.1 On Focus (Level A)**: Moving focus to an input element must never automatically trigger a context change (such as submitting a form or opening a new browser tab).
- **3.3.1 Error Identification (Level A)**: If an input validation error is detected, the item in error is identified and described to the user in text.
- **3.3.2 Labels or Instructions (Level A)**: Labels or instructions are provided when content requires user input. Never rely exclusively on floating or ephemeral `placeholder` attributes.

### Principle 4: Robust
- **4.1.2 Name, Role, Value (Level A)**: For all user interface components (including form elements, links, and custom widgets), the accessible name and role can be programmatically determined by assistive technologies, and notification of changes to these states is available to user agents.
- **4.1.3 Status Messages (Level AA)**: Status messages and asynchronous updates must be announced to assistive technologies without receiving focus, utilizing ARIA live regions (`aria-live="polite"` or `role="status"`).
