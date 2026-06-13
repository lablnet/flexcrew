# Finance Workspace Reconciliation & Export Playbook

Guidelines for reconciling and exporting FlexCrew Finance mode workspaces into corporate financial models.

---

## 1. Integrity Reconciliation Checklist
- [ ] **Integer Minor Units Conversion**: Ensure all minor units (cents) are cleanly converted to decimal currency ($) by dividing by 100.0.
- [ ] **Accounting Equality Check**: Verify $\text{Assets} = \text{Liabilities} + \text{Owner's Equity}$ across all exported periods.
- [ ] **Cash Flow Reconciliation**: Verify that $\text{Beginning Cash} + \text{Operating CF} + \text{Investing CF} + \text{Financing CF} = \text{Ending Cash}$.
- [ ] **Provenance Metadata**: Embed source filenames, sheets, and calculation revisions in the exported cover sheet.

## Accounting Equality & Reconciliation Verification
1. **Balance Sheet Equation**: $\text{Total Assets} = \text{Total Liabilities} + \text{Total Equity}$.
2. **Net Income Alignment**: Net Income on Income Statement must link directly to Retained Earnings on Balance Sheet.
3. **Cash Flow Bridge**: Ending Cash on Cash Flow Statement must equal Cash on Balance Sheet.
