# PDF Task Playbook: Programmatic Document Generation with ReportLab

Guides building publication-quality PDF reports with ReportLab Platypus.

## Rules
1. Use `SimpleDocTemplate` with standard margins (0.5 to 0.75 in).
2. Define custom `ParagraphStyle` hierarchy: Title, Heading1, Heading2, BodyText, Callout.
3. Construct `Table` flowables with explicit column widths and `TableStyle` commands (background colors, grid borders, inner grid padding).
4. Implement a canvas page maker function for running headers, footers, and page numbers ("Page X of Y").

## ReportLab Platypus Page Layout Guidelines
- Use `SimpleDocTemplate` with explicit margins (0.5 to 0.75in).
- Construct tables with explicit column widths and `TableStyle` grid formatting.
- Implement canvas callback (`onFirstPage`, `onLaterPages`) for running headers and page numbers.
