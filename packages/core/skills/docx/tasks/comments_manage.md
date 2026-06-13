# Task: Review Comments Management

## Managing Reviewer Comments

Word stores comments in `word/comments.xml` with anchor tags in `word/document.xml`:
- `<w:commentRangeStart w:id="N"/>`
- `<w:commentRangeEnd w:id="N"/>`
- `<w:commentReference w:id="N"/>`

### Common Workflows
1. **Extracting comments**: Parse `word/comments.xml` to list author, timestamp, comment text, and resolution status (`w:done`).
2. **Adding comments**: Insert matching range tags in `word/document.xml` wrapping the target run, and append the `<w:comment>` block in `word/comments.xml`. Ensure `[Content_Types].xml` and relationships (`word/_rels/document.xml.rels`) include `comments.xml`.
3. **Stripping comments for final delivery**:
```bash
run_skill_script name="docx" script="scripts/comments_strip.py" args=["draft.docx", "--out", "final.docx"]
```

