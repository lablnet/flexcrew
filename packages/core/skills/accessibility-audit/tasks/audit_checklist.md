# Complete Web Accessibility (WCAG 2.1/2.2 AA) Audit Checklist

Use this structured checklist when conducting an end-to-end accessibility review on a web view, design system component, or application flow.

---

## 1. Automated & Static Code Inspection
- [ ] **HTML Page Language**: `<html lang="en">` exists with valid ISO language code.
- [ ] **Document Title**: `<title>` uniquely describes the current page and purpose.
- [ ] **Landmarks Present**: Page contains exactly one `<main>`, and appropriate `<header>`, `<nav>`, and `<footer>` elements.
- [ ] **Headings Hierarchy**: Exactly one `<h1>` per page. Heading levels (`<h1>` through `<h6>`) do not skip levels.
- [ ] **Image Alternatives**:
  - Informative images have descriptive `alt="Description"`.
  - Decorative images have empty `alt=""` or `aria-hidden="true"`.
  - Complex charts/infographics have extended text descriptions or data table alternatives.
- [ ] **Form Control Associations**:
  - Every `<input>`, `<select>`, and `<textarea>` is explicitly linked to a `<label>` via `htmlFor="id"` or wrapped inside `<label>`.
  - Required fields indicate requirement programmatically (`required` or `aria-required="true"`) and visually.
  - Helper and error text are linked to inputs via `aria-describedby`.

---

## 2. Keyboard Navigation Walkthrough
- [ ] **Bypass Blocks**: "Skip to Main Content" link appears on the first Tab press and moves focus past global navigation.
- [ ] **Full Tab Reachability**: All interactive controls (buttons, links, inputs, tabs, dropdowns) can receive focus via keyboard.
- [ ] **Logical Tab Order**: Tab sequence matches the logical reading order and visual flow of the page.
- [ ] **Visible Focus Rings**: Every focusable element has a distinct, high-contrast focus indicator (e.g., `:focus-visible { outline: 2px solid #2563EB; outline-offset: 2px; }`).
- [ ] **No Keyboard Traps**: Focus can move in and out of all widgets, modals, and date pickers without getting stuck.
- [ ] **Modal Focus Management**:
  - Focus moves into modal on open.
  - Focus is trapped within modal while open.
  - `Escape` dismisses the modal.
  - Focus returns to trigger button on modal close.
- [ ] **Keyboard Widget Semantics**:
  - Dropdown menus open on `Enter` / `Space` and navigate via Arrow keys.
  - Tabs navigate via Arrow keys; Tab key exits the tablist to the active panel.
  - Accordion panels expand/collapse with `Enter` / `Space`.

---

## 3. Visual & Color Verification
- [ ] **Normal Text Contrast**: Text < 18pt regular / < 14pt bold meets minimum **4.5:1** contrast ratio against its background.
- [ ] **Large Text Contrast**: Text ≥ 18pt regular / ≥ 14pt bold meets minimum **3.0:1** contrast ratio.
- [ ] **UI Component Contrast**: Form field borders, button edges, and active indicators meet minimum **3.0:1** contrast against adjacent backgrounds.
- [ ] **Color Independence**: Form validation errors, active states, and alert banners use icons, text, or shapes in addition to color.
- [ ] **Reflow at 320px**: Entire layout reflows into a single column at 320px CSS width (400% zoom at 1280px) with zero horizontal scrolling.
- [ ] **Text Resizing**: Page remains fully readable and usable when browser text size is increased to 200%.

---

## 4. Screen Reader Verification
- [ ] **Accessible Names**: All icon-only buttons have an accessible name (`aria-label="Delete project"`).
- [ ] **Role & State Accuracy**: Custom controls announce proper roles (`role="switch"`, `role="tab"`) and dynamic states (`aria-expanded="true/false"`, `aria-checked="true/false"`, `aria-selected="true/false"`).
- [ ] **Live Regions**: Asynchronous updates (toast notifications, search results count) announce via `aria-live="polite"` or `role="status"`.
- [ ] **Error Announcement**: Form submission failures announce via `role="alert"` or `aria-live="assertive"`.
- [ ] **Tables Structure**: Data tables have explicit `<th>` column headers with `scope="col"` and row headers with `scope="row"`.
