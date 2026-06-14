# WCAG 2.1 & 2.2 Level A & AA Full Compliance Checklist

| SC ID | Name | Level | Core Requirement | Common Violation | Fix Pattern |
|---|---|---|---|---|---|
| **1.1.1** | Non-text Content | A | All non-text content has text alternative | Missing `alt` on `<img>` or decorative icon announced | `alt="description"` or `aria-hidden="true"` |
| **1.3.1** | Info and Relationships | A | Structure programmatically determined | Headings styled with `<p className="font-bold">` | Use semantic `<h1>`-`<h6>`, `<fieldset>`, `<table>` |
| **1.3.2** | Meaningful Sequence | A | Reading order matches visual layout | CSS flex `order` / floats alter logical DOM order | Match DOM sequence to visual layout |
| **1.4.1** | Use of Color | A | Color not sole visual indicator | Required fields only indicated by red text | Add asterisk `*` and text `(required)` |
| **1.4.3** | Contrast (Minimum) | AA | 4.5:1 text, 3:1 large text | Gray `#94A3B8` on white `#FFFFFF` (2.4:1 ratio) | Darken text to `#475569` or darker |
| **1.4.10** | Reflow | AA | Content reflows at 320px width without horizontal scroll | Fixed width `width: 900px` breaks mobile view | Use fluid layouts `max-w-full`, responsive grids |
| **1.4.11** | Non-text Contrast | AA | 3:1 contrast on UI controls & borders | Light gray input border `#E2E8F0` on white | Increase border contrast to `#94A3B8` or `#64748B` |
| **2.1.1** | Keyboard | A | All functionality operable via keyboard | Click handlers on `<div>` with no keyboard handler | Use `<button>` or add `onKeyDown` (Enter/Space) |
| **2.1.2** | No Keyboard Trap | A | Focus never locked indefinitely | Custom date picker traps `Tab` key | Allow `Tab` or `Escape` to exit component |
| **2.4.1** | Bypass Blocks | A | Mechanism to bypass repeated blocks | No skip link; user must tab 40 times past header | Add `<a href="#main" className="sr-only focus:not-sr-only">Skip to content</a>` |
| **2.4.3** | Focus Order | A | Focus order preserves meaning | Hidden mobile drawer elements remain in Tab sequence | Apply `inert` or `aria-hidden="true"` when hidden |
| **2.4.7** | Focus Visible | AA | Keyboard focus indicator is visible | `outline: none` without alternative style | Apply `:focus-visible { outline: 2px solid ... }` |
| **2.5.8** | Target Size (Minimum) | AA (2.2) | Touch target size ≥ 24x24px | Tiny 12x12px close button with no padding | Add padding `p-2` to expand hit area to 24x24px |
| **3.2.1** | On Focus | A | Component receiving focus doesn't trigger context change | Auto-submitting dropdown on focus | Submit only on explicit button click or Enter |
| **3.3.1** | Error Identification | A | Errors identified and described in text | Only red outline on failed input | Add visible text error message linked with `aria-describedby` |
| **3.3.2** | Labels or Instructions | A | Labels provided when content requires input | Input relies solely on `placeholder` | Provide explicit `<label htmlFor="id">` |
| **4.1.2** | Name, Role, Value | A | Assistive tech can determine name and state | Custom switch lacks `role="switch"` and `aria-checked` | Add correct ARIA role and state attributes |

