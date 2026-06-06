# Translation & Localization (i18n) Playbook

1. **String Extraction**: Extract user-facing copy into resource bundles (`en.json`, `es.json`).
2. **ICU MessageFormat**: Use standardized pluralization (`{count, plural, one{# item} other{# items}}`).
3. **Bidirectional Support**: Ensure CSS supports RTL (Right-to-Left) languages using logical properties (`margin-inline-start`).

## Software Translation & Localization (i18n) Playbook

### Step 1: Key Extraction & Resource Bundles
- Extract all user-facing strings into JSON resource bundles (`en.json`, `de.json`, `ja.json`).
- Never concatenate sentence fragments; use parameterized template strings.

### Step 2: Pluralization & Formatting
- Implement ICU MessageFormat for plural rules and gender agreement.
- Format dates, numbers, and currencies using the browser's native `Intl` API.

### Step 3: RTL Layout Support
- Verify that CSS uses logical properties (`margin-inline-start`, `padding-inline-end`) to automatically adapt to Arabic and Hebrew RTL layouts.
