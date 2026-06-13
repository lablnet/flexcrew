# Task: Redaction & Anonymization

## Safe Redaction Protocol
Visual black bars or font color changes are **not** true redactions. The underlying text remains searchable and extractable in XML.

1. **Destructive Redaction**:
   - Matches must be completely replaced in the XML string with placeholder tokens (e.g. `[REDACTED]`).
   - Scrub headers (`header1.xml`, `header2.xml`), footers (`footer1.xml`), footnotes, endnotes, and comments.
2. **Metadata Scrubbing**:
   - Scrub `docProps/core.xml` (`dc:creator`, `cp:lastModifiedBy`).
   - Remove revision identifiers (`rsidR`, `rsidRDefault`, `rsidP`) from paragraph and run tags.

### Execution
```bash
run_skill_script name="docx" script="scripts/redact_docx.py" args=["contract.docx", "contract_clean.docx", "--emails", "--phones"]
```

