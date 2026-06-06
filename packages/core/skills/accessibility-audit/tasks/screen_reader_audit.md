# Screen Reader & Semantic Structure Audit Playbook

This playbook outlines testing web pages using screen readers (VoiceOver on macOS/iOS, NVDA on Windows) to verify accessible names, landmark navigation, and announcement timing.

---

## 1. Screen Reader Setup & Shortcuts

### VoiceOver (macOS)
- **Start / Stop**: `Cmd + F5`
- **VoiceOver Keys (VO)**: `Control + Option`
- **Rotor Menu**: `VO + U` (Cycles through Headings, Landmarks, Links, Form Controls, Tables)
- **Read Next**: `VO + Right Arrow`
- **Read Previous**: `VO + Left Arrow`
- **Activate Element**: `VO + Space`

### NVDA (Windows)
- **Start / Stop**: `Ctrl + Alt + N`
- **Elements List**: `NVDA + F7`
- **Next Heading**: `H` (or `1-6` for specific levels)
- **Next Landmark**: `D`
- **Next Button**: `B`
- **Next Form Field**: `F`

---

## 2. Audit Verification Steps

### Step 1: Landmark Navigation
Open the Rotor / Elements List (`VO + U` or `NVDA + F7`) and inspect **Landmarks**:
- Must contain one `<main>` landmark holding core content.
- Navigation regions must be wrapped in `<nav>` elements. If multiple navs exist, each must have a distinguishing `aria-label` (e.g., `<nav aria-label="Primary">`, `<nav aria-label="Footer">`).
- Header and Footer should be properly marked with `<header>` and `<footer>`.

### Step 2: Heading Hierarchy
Inspect the **Headings Tree**:
- Exactly **one `<h1>`** per page representing the page title.
- Heading levels must not skip: `<h1>` → `<h2>` → `<h3>`. Never jump from `<h2>` directly to `<h4>`.
- Headings must not be empty or used purely for visual sizing.

### Step 3: Accessible Names (Name Calculation)
Every interactive element must announce:
1. **Name**: What the element is called (e.g., "Submit Application", "Close dialog").
2. **Role**: What type of control it is (e.g., "button", "link", "checkbox", "tab").
3. **State / Value**: Current state (e.g., "expanded", "collapsed", "checked", "selected").

---

## 3. ARIA Live Regions & Dynamic Notifications

When content updates dynamically without a full page reload (e.g., form submission errors, toast notifications, search filtering results):

```tsx
// ❌ WRONG: Visual-only alert. Screen reader users get zero feedback!
<div className="toast error">Payment failed</div>

// ✅ CORRECT: Polite or assertive live region
// Use 'polite' for non-critical status updates (waits until speech finishes)
<div role="status" aria-live="polite" className="sr-only">
  Filtered results: 24 items found.
</div>

// Use 'assertive' / role="alert" for immediate critical errors (interrupts speech)
<div role="alert" aria-live="assertive" className="toast error">
  Payment failed: Credit card expired.
</div>
```

