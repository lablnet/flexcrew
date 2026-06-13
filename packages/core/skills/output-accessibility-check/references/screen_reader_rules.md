# Screen Reader Document Compatibility Standards

- PDF Universal Accessibility (PDF/UA ISO 14289) compliance.
- Structured document outline tree for screen reader navigation.

## Screen Reader Compatibility Standards for Document Deliverables

### PDF/UA (ISO 14289) Requirements
1. **Document Structure Tree**: Logical reading order defined via tagged PDF elements (`<Document>`, `<Part>`, `<H1>`, `<H2>`, `<P>`, `<Table>`).
2. **Alternative Text**: Every figure (`<Figure>`) must have an alternative text string (`/Alt`) explaining its visual meaning.
3. **Table Headers**: Data tables must explicitly declare header cells (`<TH>`) associated with data cells (`<TD>`).

### Word (.docx) Accessibility Requirements
1. Use built-in Heading Styles (`Heading 1`, `Heading 2`) rather than custom font styling.
2. Mark table header rows with Repeat Header Rows (`<w:tblHeader/>`) across page breaks.
3. Provide descriptive alternative text on all inline shapes, charts, and drawings.
