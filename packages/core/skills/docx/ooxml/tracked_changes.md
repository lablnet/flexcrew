# OOXML: Tracked Changes Technical Reference

## XML Markup Specification

### Insertion (`<w:ins>`)
```xml
<w:ins w:id="1" w:author="Reviewer" w:date="2026-11-12T00:00:00Z">
    <w:r>
        <w:rPr>
            <w:rFonts w:ascii="Calibri"/>
        </w:rPr>
        <w:t>inserted content</w:t>
    </w:r>
</w:ins>
```

### Deletion (`<w:del>`)
```xml
<w:del w:id="2" w:author="Reviewer" w:date="2026-11-12T00:00:00Z">
    <w:r>
        <w:delText>deleted content</w:delText>
    </w:r>
</w:del>
```

## Rules for Manual OOXML Patching
1. `w:id` must be an integer unique across the entire `word/document.xml`.
2. Inside `<w:del>`, use `<w:delText>` rather than `<w:t>`.
3. Tracked paragraph marks must be recorded via `<w:rPr><w:rPrChange ...></w:rPrPrChange></w:rPr>`.

