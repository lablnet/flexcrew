---
name: accessibility-audit
description: Comprehensive accessibility evaluation and remediation for web interfaces, React components, and digital documents against WCAG 2.1/2.2 AA standards. Use when auditing UI components, fixing color contrast, managing focus rings and keyboard traps, implementing ARIA live regions and semantics, or preparing VPAT/compliance reports.
agents: [coding, design, cowork]
runtime: python
allowed-tools: [read_file, write_file, edit_file, text_search, run_skill_script]
---

# Accessibility (A11y) Audit & Remediation Guide

This skill provides an institutional-grade protocol for auditing, remediating, and certifying web applications, component libraries, and digital documents against **WCAG 2.1 and WCAG 2.2 Level A and AA** standards.

---

## 1. Non-Negotiable Core Principles (The POUR Framework)

Every accessibility review evaluates interfaces against the four foundational WCAG pillars:

1. **Perceivable**: Information and user interface components must be presentable to users in ways they can perceive.
   - Non-text content (images, icons, charts) must have meaningful text alternatives (`alt`, `aria-label`).
   - Color must **never** be used as the sole visual means of conveying information, indicating an action, prompting a response, or distinguishing a visual element.
   - Minimum contrast ratio of **4.5:1** for regular text (<18pt / <14pt bold) and **3:1** for large text (≥18pt or ≥14pt bold) and active UI components/borders.
   - Text can be resized up to 200% without loss of content or functionality; page must reflow down to 320px CSS width without horizontal scrolling (1.4.10 Reflow).

2. **Operable**: User interface components and navigation must be operable via keyboard and assistive tech.
   - All interactive controls (buttons, links, inputs, sliders, dropdowns) must be fully navigable and actionable via keyboard alone (`Tab`, `Shift+Tab`, `Enter`, `Space`, and Arrow keys).
   - **No keyboard traps**: A user must never get stuck inside a component (e.g., date picker, modal, rich text editor).
   - **Focus indicator**: Focus must be prominently visible at all times. Never write `outline: none` without providing an explicit, high-contrast replacement ring (`outline: 2px solid #2563EB; outline-offset: 2px`).
   - Focus order must follow a logical reading sequence that matches the visual layout.

3. **Understandable**: Information and the operation of user interface must be understandable.
   - Document language must be declared (`<html lang="en">`).
   - Form inputs must have persistent, programmatically associated labels (`<label htmlFor="id">` or `aria-labelledby`), unambiguous helper text, and clear error announcements.
   - Predictable navigation and consistent UI component behavior across all views.

4. **Robust**: Content must be robust enough that it can be interpreted reliably by a wide variety of user agents, including screen readers.
   - Strict HTML semantics: use native elements (`<button>`, `<a>`, `<input>`, `<dialog>`) instead of clickable `<div>` or `<span>` wrappers.
   - Correct ARIA implementation: ARIA is an enhancement layer for semantics, **never** a substitute for native HTML elements (First Rule of ARIA).

---

## 2. Severity Classification Matrix

When conducting an audit, classify every finding using this standard enterprise rubric:

| Severity | Criteria | Impact | Remediation SLA |
|---|---|---|---|
| **Blocker (Level A Violation)** | Total barrier: keyboard trap, inaccessible authentication/checkout, missing form labels on core flow, zero focus visibility. | User cannot complete task; assistive tech crashes or gets trapped. | Immediate hotfix (P0) |
| **Critical (Level A/AA Violation)** | Major barrier: missing alt text on data charts, broken ARIA role/state on custom dropdown, missing skip link, invalid document outline. | Task completion requires extreme effort, workaround, or external assistance. | Current sprint (P1) |
| **Major (Level AA Violation)** | Contrast failure on secondary text (<4.5:1), touch targets <24x24px (WCAG 2.2), layout breaks at 200% zoom. | Significant difficulty or fatigue for low-vision/motor-impaired users. | Next sprint (P2) |
| **Minor (Best Practice)** | Redundant ARIA attributes, missing landmark labels when multiple exist, non-descriptive link text ("click here"). | Annoyance or friction; does not prevent task completion. | Backlog (P3) |

---

## 3. Standard Audit Workflow

```mermaid
flowchart TD
    A[Step 1: Code & DOM Static Scan] --> B[Step 2: Keyboard-Only Navigation Walkthrough]
    B --> C[Step 3: Visual & Contrast Audit 4.5:1 / 3:1]
    C --> D[Step 4: Screen Reader Semantic Verification]
    D --> E[Step 5: Reflow & Zoom Test 200% / 320px]
    E --> F[Step 6: Remediation & Regression Verification]
```

### Phase 1: Static Code Inspection
- Inspect HTML/JSX hierarchy for proper landmarks: `<header>`, `<nav>`, `<main>`, `<aside>`, `<footer>`.
- Confirm heading order is strictly hierarchical (`<h1>` → `<h2>` → `<h3>`); never skip heading levels for visual styling.
- Check form controls: verify `<label htmlFor="...">` matches input `id`.
- Scan for anti-patterns: `onClick` on non-interactive elements without `tabIndex={0}`, `role="button"`, and keyboard event handlers (`onKeyDown` handling Enter and Space).

### Phase 2: Keyboard & Focus Traversal
- Unplug mouse / disable trackpad. Navigate the entire page using only `Tab`, `Shift+Tab`, `Enter`, `Space`, `Escape`, and arrow keys.
- Test modal dialogs:
  1. Opening a modal must move focus immediately to the modal title or first focusable element.
  2. Background content must be inert (`aria-hidden="true"` or `inert` attribute).
  3. Tabbing past the last interactive element must cycle back to the first (focus trap).
  4. Pressing `Escape` must close the modal.
  5. Closing the modal must restore focus to the trigger element that opened it.

### Phase 3: Contrast Verification
- Run color contrast calculations using `scripts/audit_contrast.py`.
- Ensure placeholder text meets minimum 4.5:1 or uses floating label patterns.
- Ensure error borders and validation messages have distinct visual icons in addition to red color.

---

## 4. Package Structure & Sub-Playbooks

This skill includes dedicated task playbooks and technical reference tables:

- **Tasks**:
  - `tasks/keyboard_audit.md`: Step-by-step procedure for testing keyboard navigation, focus traps, and custom widgets.
  - `tasks/screen_reader_audit.md`: Protocol for auditing screen reader output (VoiceOver, NVDA, JAWS), accessible names, and live regions.
  - `tasks/contrast_and_visual.md`: Color deficiency simulation, contrast math, and reflow testing procedures.
- **References**:
  - `references/wcag_checklist.md`: Complete WCAG 2.1/2.2 Level A and AA checklist with exact success criteria IDs and remediation patterns.
  - `references/aria_patterns.md`: Reference implementations for custom accessible widgets (Modals, Dropdowns, Tabs, Accordions, Comboboxes).
- **Scripts**:
  - `scripts/audit_contrast.py`: Automated tool to verify luminance and contrast ratios between foreground and background colors.

---

## 5. Quick Verification Snippets

### Verifying Contrast with VM Script:
```bash
# Calculate contrast between foreground and background hex values
python packages/core/skills/accessibility-audit/scripts/audit_contrast.py --fg "#4F46E5" --bg "#FFFFFF"
# Output: Ratio: 5.68:1 (Passes AA Normal Text, AA Large Text, AAA Large Text)
```

### Correct Accessible Button Pattern (React):
```tsx
// ❌ WRONG: Non-semantic div without keyboard handling or role
<div onClick={handleClick} className="btn-save">Save</div>

// ❌ WRONG: Icon button with no accessible text
<button onClick={handleDelete}><TrashIcon /></button>

// ✅ CORRECT: Semantic button with accessible label and visible focus ring
<button
  type="button"
  onClick={handleDelete}
  aria-label="Delete project budget"
  className="p-2 rounded-lg text-slate-700 hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:ring-offset-2"
>
  <TrashIcon className="w-5 h-5" aria-hidden="true" />
</button>
```

### Correct Accessible Dialog Pattern (HTML5):
```html
<dialog id="confirm-modal" aria-labelledby="modal-title" aria-describedby="modal-desc">
  <h2 id="modal-title">Confirm Deletion</h2>
  <p id="modal-desc">Are you sure you want to delete this dataset? This action cannot be undone.</p>
  <div class="actions">
    <button type="button" id="cancel-btn">Cancel</button>
    <button type="button" id="confirm-btn" class="danger">Delete</button>
  </div>
</dialog>
```
