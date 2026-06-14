# OOXML: Hyperlinks and Dynamic Fields

## Hyperlinks

### External Hyperlink
In `word/_rels/document.xml.rels`:
```xml
<Relationship Id="rIdLink1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.com" TargetMode="External"/>
```
In `word/document.xml`:
```xml
<w:hyperlink r:id="rIdLink1">
    <w:r>
        <w:rPr><w:rStyle w:val="Hyperlink"/></w:rPr>
        <w:t>Click here</w:t>
    </w:r>
</w:hyperlink>
```

### Internal Hyperlink (Bookmarks)
```xml
<w:hyperlink w:anchor="MyBookmarkName">
    <w:r>
        <w:rPr><w:rStyle w:val="Hyperlink"/></w:rPr>
        <w:t>Jump to Section</w:t>
    </w:r>
</w:hyperlink>
```

## Dynamic Fields (Page Numbers, Dates, TOC)
Page numbers are rendered via complex fields:
```xml
<w:fldSimple w:instr="PAGE"/>
<!-- Or complex sequence: -->
<w:p>
    <w:r><w:fldChar w:fldCharType="begin"/></w:r>
    <w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r>
    <w:r><w:fldChar w:fldCharType="separate"/></w:r>
    <w:r><w:t>1</w:t></w:r>
    <w:r><w:fldChar w:fldCharType="end"/></w:r>
</w:p>
```

