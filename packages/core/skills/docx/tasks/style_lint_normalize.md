# Task: Style Linting & Normalization

## Formatting Consistency Guidelines
1. **Typography Cohesion**:
   - Limit the entire document to at most two font families (one for headings, one for body/tables).
   - Enforce uniform paragraph spacing: 1.15 to 1.25 line height, 4pt-8pt space after.
2. **Heading Normalization**:
   - Avoid manual character bolding on Normal paragraphs to fake headings; apply proper `Heading 1-4` styles.
   - Disallow empty blank paragraphs (`<w:p/>`) for vertical spacing; use `space_after` and `space_before` properties.
3. **Table Styling**:
   - Uniform border styling across all tables (subtle grey borders, no harsh default double lines).
   - Right-align numeric columns; left-align textual columns.

