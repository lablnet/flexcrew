# Keyboard Accessibility & Focus Traversal Playbook

This playbook provides actionable steps to audit and remediate keyboard interaction issues in web applications and design systems.

---

## 1. Keyboard Audit Protocol

### Step 1: Sequential Navigation Test
1. Place cursor in the browser address bar.
2. Press `Tab` repeatedly to move focus through the entire page.
3. Observe:
   - Does every interactive control receive focus? (Links, buttons, form inputs, custom toggles, sliders).
   - Does focus follow a predictable, logical top-to-bottom, left-to-right reading order?
   - Is the focused element visibly highlighted with a distinct outline?
4. Press `Shift + Tab` to move backwards. Does focus reverse cleanly through the identical path?

### Step 2: Skip Link Verification
1. On the very first `Tab` press on a fresh page load, a "Skip to Main Content" link must appear visually.
2. Pressing `Enter` on this skip link must move keyboard focus directly to the `<main id="main-content">` landmark, bypassing repetitive header navigation links.

### Step 3: Complex Interactive Widgets
- **Dialogs / Modals**:
  - Focus must move into the modal upon opening.
  - Tabbing out of the last button must wrap around to the first element in the modal (Focus Trap).
  - Pressing `Escape` must dismiss the modal and return focus to the triggering element.
- **Tabs (`role="tablist"`)**:
  - `Tab` moves focus to the active tab.
  - Left / Right Arrow keys cycle between tabs.
  - `Enter` or `Space` activates the selected tab panel.
- **Dropdown Menus & Selects**:
  - `Space` or `Enter` opens the menu.
  - Up / Down Arrow keys navigate menu items.
  - `Escape` closes the menu and returns focus to the menu trigger.
  - Typing a letter jumps to the next item starting with that letter.
- **Accordions**:
  - `Enter` or `Space` toggles the panel expanded/collapsed state.
  - Tab moves naturally to the next header or interactive child.

---

## 2. Common Failures & Code Remediation

### Defect 1: Suppressed Focus Indicator (`outline: none`)
```css
/* ❌ VIOLATION: WCAG 2.4.7 Focus Visible */
button:focus {
  outline: none;
}

/* ✅ REMEDIATION: High-contrast focus indicator with distinct offset */
button:focus-visible {
  outline: 2px solid #2563EB;
  outline-offset: 2px;
}
```

### Defect 2: Clickable Non-Interactive Element
```tsx
// ❌ VIOLATION: WCAG 2.1.1 Keyboard
<div className="card" onClick={() => navigate('/item/42')}>
  <h3>Item 42</h3>
</div>

// ✅ REMEDIATION: Use native interactive anchor or button
<article className="card">
  <h3>
    <a href="/item/42" className="focus:underline">Item 42</a>
  </h3>
</article>
```

### Defect 3: Modal Leaking Focus to Background
```tsx
// ✅ REMEDIATION: Trap focus inside modal using inert or custom loop
useEffect(() => {
  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') onClose();
    if (e.key === 'Tab') {
      const focusables = modalRef.current?.querySelectorAll<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
      );
      if (!focusables || focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];

      if (e.shiftKey && document.activeElement === first) {
        last.focus();
        e.preventDefault();
      } else if (!e.shiftKey && document.activeElement === last) {
        first.focus();
        e.preventDefault();
      }
    }
  };
  window.addEventListener('keydown', handleKeyDown);
  return () => window.removeEventListener('keydown', handleKeyDown);
}, [onClose]);
```

