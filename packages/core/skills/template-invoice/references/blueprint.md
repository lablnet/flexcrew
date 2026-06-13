# Structural Blueprint: Commercial Tax Invoice & Billing Statement

## Document Architecture
This blueprint defines the required institutional structure, headings, metrics, and quality criteria for generating `Commercial Tax Invoice & Billing Statement` deliverables.

## Required Sections & Hierarchies
- **1. Header: Seller & Buyer Legal Entities & Tax IDs**
- **2. Invoice Number, Issue Date, Due Date, PO Number**
- **3. Line Items Table (Description, Qty, Unit Price, Tax, Subtotal)**
- **4. Totals Block: Subtotal, Discount, Tax, Total Payable**
- **5. Payment Details: Wire / ACH / Swift / IBAN / Reference**
- **6. Terms of Service, Late Fee Policies & Jurisdiction**

## Core Metrics & KPIs to Calculate
- `Net 30/60 Compliance`
- `Calculated Line Item Precision`
- `Tax Rate Accuracy`

## Writing & Formatting Guidelines
1. **Target Engine**: Delegate to `docx` for final file rendering and styling.
2. **Executive Tone**: Direct, rigorous, and quantified. Avoid passive corporate jargon.
3. **Typography & Layout**:
   - Ensure clear contrast and structural whitespace.
   - Use standardized tables with bold headers, subtle alternating fills, and right-aligned numeric data.
4. **Verification**: Always execute the `docx` verification script inside the VM to inspect generated previews.
