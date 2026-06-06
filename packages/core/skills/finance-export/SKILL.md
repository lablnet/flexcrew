---
name: finance-export
description: Export atomic, revision-checked Finance workspaces into institutional Excel models, formatted CSV balance sheets, or PDF financial memos. Use when asked to export cash flow projections, budget variance tables, or financial scenarios from FlexCrew Finance mode.
agents: [finance, cowork]
runtime: python
requires: [openpyxl]
allowed-tools: [read_file, write_file, edit_file, run_skill_script]
---

# Finance Workspace Export & Financial Statement Serialization Skill

Governs the export and reconciliation of atomic financial workspace snapshots (`$FLEXCREW_HOME/finance/workspaces/`) into auditable, institutional-grade deliverables.

---

## 1. Institutional Accounting & Export Rules

1. **Integer Minor Units Discipline**:
   - All internal calculations in FlexCrew Finance operate in integer minor units (e.g. cents).
   - When exporting to Excel/CSV, convert to standard decimal currency (`$12,450.50`) and format cells explicitly (`$#,##0.00`).
2. **Deterministic Cash Movement**:
   - Differentiate operating cash inflows/outflows from accounting accrual profit.
   - Every exported financial statement must display clear period indicators, revision timestamps, and source sheet references.
3. **Format Standards**:
   - Balance Sheet equation must balance: $	ext{Assets} = 	ext{Liabilities} + 	ext{Equity}$.
   - Include automated check rows (`=Assets - (Liabilities + Equity)`) highlighted in red if non-zero.

---

## 2. Package Structure
- `tasks/export_reconciliation.md`: General ledger reconciliation and export checks.
- `references/accounting_mappings.md`: Chart of accounts mapping rules and financial statement lines.
