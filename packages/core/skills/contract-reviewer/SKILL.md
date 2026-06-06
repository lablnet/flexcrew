---
name: contract-reviewer
description: Rigorous commercial and software contract review (MSAs, SOWs, NDAs, SaaS Agreements, Vendor Terms). Use when reviewing legal terms, identifying unfavorable clauses, auditing liability caps, indemnification scopes, and intellectual property ownership.
agents: [cowork]
runtime: none
allowed-tools: [read_file, write_file, edit_file, text_search]
---

# Commercial Contract Review & Risk Classification Skill

*(Note: Provides commercial analysis and risk flagging; does not constitute formal licensed legal advice).*

This skill guides the structured review of software agreements, Master Services Agreements (MSAs), Statements of Work (SOWs), and Non-Disclosure Agreements (NDAs).

---

## 1. High-Risk Contractual Red Flags

1. **Uncapped Liability**:
   - Uncapped or aggregate liability exceeding 1x-2x annual contract value (ACV) is a primary commercial risk.
   - Exceptions to liability caps should be strictly limited to gross negligence, willful misconduct, and breach of confidentiality.
2. **Indemnification Scope**:
   - Ensure IP infringement indemnification is mutual and includes standard exclusions (customer modifications, combinations with third-party software).
3. **Intellectual Property (IP) Transfer**:
   - Work-for-hire provisions must not inadvertently assign background IP, core platform tools, or reusable libraries to the client.
4. **Unilateral Auto-Renewal & Payment Terms**:
   - Auto-renewals with narrow notice windows (< 30 days) or payment terms beyond Net 60.

---

## 2. Package Structure
- `tasks/clause_analysis.md`: Step-by-step contract parsing protocol.
- `references/risk_classification.md`: Red / Yellow / Green risk scoring rubric.
