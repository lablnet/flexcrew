# OOXML: Comments Technical Reference

## Required File Architecture

1. **`[Content_Types].xml`**:
   Must register the comments content type:
   ```xml
   <Override PartName="/word/comments.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml"/>
   ```

2. **`word/_rels/document.xml.rels`**:
   Must declare relationship between document and comments:
   ```xml
   <Relationship Id="rIdComments" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments" Target="comments.xml"/>
   ```

3. **`word/comments.xml`**:
   ```xml
   <w:comments xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
       <w:comment w:id="1" w:author="Agent" w:date="2026-11-12T00:00:00Z" w:initials="AG">
           <w:p>
               <w:r><w:t>Please review this section.</w:t></w:r>
           </w:p>
       </w:comment>
   </w:comments>
   ```

4. **Anchors in `word/document.xml`**:
   The commented run must be flanked by range markers:
   ```xml
   <w:commentRangeStart w:id="1"/>
   <w:r><w:t>Target text being reviewed</w:t></w:r>
   <w:commentRangeEnd w:id="1"/>
   <w:r><w:commentReference w:id="1"/></w:r>
   ```

