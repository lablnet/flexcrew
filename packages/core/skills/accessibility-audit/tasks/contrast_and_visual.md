# Color Contrast & Visual Accessibility Playbook

This playbook outlines procedures for auditing color contrast, text sizing, reflow, and color independence under WCAG 2.1 & 2.2 Level AA.

---

## 1. Contrast Math & Thresholds

Under WCAG 2.1 Success Criterion 1.4.3 (Contrast Minimum):

- **Normal Text (< 18pt or < 14pt bold)**:
  - Required Ratio: **4.5:1** minimum against its direct background.
- **Large Text (≥ 18pt regular or ≥ 14pt bold)**:
  - Required Ratio: **3.0:1** minimum.
- **UI Components & Graphical Objects (SC 1.4.11)**:
  - Form field borders, active button borders, selected radio indicators, and charts must maintain **3.0:1** contrast against adjacent backgrounds.

---

## 2. Reflow & Zoom Verification (SC 1.4.10)

Users with low vision frequently zoom their browsers up to 400%.
1. Open the browser DevTools and set viewport width to **1280px** at **400% zoom** (equivalent to CSS width **320px**).
2. Verify:
   - Does all content reflow into a single vertical column?
   - Is horizontal scrolling completely absent (except for data tables and preformatted code blocks)?
   - Are any fixed headers or footers obscuring more than 30% of the viewport?
   - Do sticky buttons block modal content?

---

## 3. Color Independence Audit (SC 1.4.1)

Color must never be the only indicator of state, error, or selection.

### Form Validation Example:
```tsx
// ❌ WRONG: Color only. Red-green colorblind users cannot detect the error state.
<input className={hasError ? "border-red-500" : "border-gray-300"} />

// ✅ CORRECT: Color + Icon + Explicit Error Text associated via aria-describedby
<div className="form-group">
  <label htmlFor="email">Work Email</label>
  <div className="relative">
    <input
      id="email"
      type="email"
      aria-invalid={hasError}
      aria-describedby={hasError ? "email-error" : undefined}
      className={`border ${hasError ? "border-red-600 pr-10" : "border-slate-300"}`}
    />
    {hasError && <ExclamationCircleIcon className="w-5 h-5 text-red-600 absolute right-3 top-2.5" />}
  </div>
  {hasError && (
    <p id="email-error" className="text-sm text-red-600 mt-1 flex items-center gap-1">
      Please provide a valid corporate email address.
    </p>
  )}
</div>
```

