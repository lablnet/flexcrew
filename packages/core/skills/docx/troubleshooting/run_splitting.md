# Troubleshooting: Run Splitting in Word XML

## The "Split Run" Problem
When searching or replacing text in DOCX via XML regex (e.g. searching for `{{NAME}}` or `[CONFIDENTIAL]`), Word frequently splits words across multiple XML `<w:r>` tags due to spelling checks, grammar tags, or formatting history:
```xml
<!-- "CONFIDENTIAL" split across 3 runs: -->
<w:r><w:t>CON</w:t></w:r>
<w:r><w:rPr><w:b/></w:rPr><w:t>FIDEN</w:t></w:r>
<w:r><w:t>TIAL</w:t></w:r>
```

## Solution
1. **Paragraph-Level Text Joins**: Concatenate all `<w:t>` elements inside a `<w:p>` to match targets.
2. **Normalized Rewriting**: When replacing patterns, clear the sibling runs and set the replacement text in the first run.

