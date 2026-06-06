# Invoice Parsing & Extraction Playbook

1. **Vendor Identification**: Extract seller legal entity, tax ID, and remittance address.
2. **Metadata Extraction**: Invoice number, date of issue, payment due date, PO number.
3. **Line Items Extraction**: Parse table into line items (description, quantity, unit price, tax, total).
4. **Totals Verification**: Assert $\text{Subtotal} + \text{Tax} - \text{Discount} = \text{Total Due}$.

## Invoice Parsing & Reconciliation Workflow

### Step 1: Layout & Boundary Extraction
- Identify vendor header block: Company legal name, Tax ID / EIN / VAT, remit-to address.
- Locate invoice metadata: Invoice number, issue date, due date, payment terms (Net 30).

### Step 2: Line Items Tabular Reconstruction
- Extract tabular grid: Description, Quantity, Unit Price, Tax Rate, and Extended Amount.
- Validate that line item extended totals equal $\text{Quantity} \times \text{Unit Price}$.

### Step 3: Mathematical Totals Re-Check
- Verify that $\sum \text{Line Items} = \text{Subtotal}$.
- Verify that $\text{Subtotal} + \text{Tax} - \text{Discount} = \text{Total Due}$.
