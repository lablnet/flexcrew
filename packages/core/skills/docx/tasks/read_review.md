# Task: Read and Review DOCX Documents

## Protocol
1. **Extraction Order**:
   - Read core properties (title, subject, author, created/modified dates, revision number).
   - Read body paragraphs, identifying styles (`Title`, `Subtitle`, `Heading 1-6`, `Normal`, `List Bullet`).
   - Extract table dimensions, cell contents, and header row declarations (`w:tblHeader`).
   - Inspect comments (`word/comments.xml`) and tracked changes (`w:ins`, `w:del`).

2. **Structure Verification**:
   - Verify table column counts align across all rows (avoid unhandled merges that break layout).
   - Check footnote/endnote references (`w:footnoteReference`, `w:endnoteReference`).
   - Identify unreferenced image drawings or missing embed IDs (`r:embed`).

