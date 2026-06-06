# PDF Troubleshooting: Corrupted Objects & Stream Decoding Errors

Common failure modes when ingesting malformed or encrypted third-party PDFs.

## Common Issues & Solutions
1. **Password Protected / Encrypted PDF**:
   - Test with `reader.is_encrypted`. If encrypted without password, attempt empty decrypt `reader.decrypt("")`.
2. **Broken XRef Table**:
   - Run `pdftk input.pdf output fixed.pdf` or `qpdf --qdf input.pdf fixed.pdf` to rebuild object tables.
3. **FlateDecode Filter Failures**:
   - Degraded stream data can be salvaged using `pdfminer.six` with permissive recovery flags.

## Repairing Corrupted PDF Documents
- If XRef table is broken, use `qpdf --repair input.pdf output.pdf` or `pdftk input.pdf output output.pdf`.
- For encrypted files without password, attempt empty decrypt: `reader.decrypt("")`.
