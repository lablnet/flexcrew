---
name: invoice-extractor
description: Extract structured billing entities, line items, VAT/tax breakdowns, PO numbers, and payment details from invoices and receipts into normalized JSON. Use when parsing vendor bills, reconciling accounting records, or automating accounts payable workflows.
agents: [cowork, coding, finance]
runtime: python
allowed-tools: [read_file, write_file, edit_file, run_skill_script]
---

# Invoice Parsing & Accounts Payable Extraction Skill

Guides the structured extraction and validation of commercial invoices into normalized accounting data models.

---

## 1. Required Invoice Fields
- **Vendor & Customer Metadata**: Legal entity names, addresses, Tax/VAT ID.
- **Invoice Identifiers**: Unique Invoice Number, PO Number, Issue Date, Due Date.
- **Line Items**: Array of items (description, unit quantity, unit price, tax rate, total).
- **Totals**: Subtotal, Discount, Tax Total, Grand Total Due, Currency code.

---

## 2. Package Structure
- `tasks/invoice_parsing.md`: Parsing workflow.
- `references/invoice_fields.md`: Standard JSON schema for invoice serialization.
