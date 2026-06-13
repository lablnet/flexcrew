---
name: document-router
description: Intelligent format routing and engine selection for document authoring requests (Word .docx, PDF, or Markdown). Use when determining the optimal document format, executive layout, and template skill based on user objectives.
agents: [cowork, coding, chat]
runtime: none
allowed-tools: [read_file, write_file]
---

# Document Router & Format Decision Engine

This skill inspects user requests for reports, memos, specifications, proposals, and summaries, routing them to the optimal document format and underlying engine.

---

## 1. Document Format Decision Matrix

| User Requirement | Recommended Format | Underlying Engine Skill | Recommended Template Skill |
|---|---|---|---|
| Editable corporate report, proposal, or strategy memo | **Microsoft Word (.docx)** | `docx` | `template-strategy-memo`, `template-system-design`, `template-proposal-sow` |
| Formal executive letterhead, agreement, or invoice | **Microsoft Word (.docx)** | `docx` | `template-minimal-letterhead`, `template-invoice`, `template-legal-memo` |
| Publication-ready vector report, pixel-perfect print layout | **PDF (.pdf)** | `pdf` | `template-research-paper` |
| Developer README, architectural decision record (ADR), technical spec | **Markdown (.md)** | Direct markdown | `architecture-decision-record`, `create-plan` |

---

## 2. Parameter Extraction & Handoff Checklist
1. **Target Audience**: Executive / Board (concise memo), Technical (system design), or Client (proposal/SOW).
2. **Review Workflow**: If tracked changes or reviewer comments are needed, strictly select `.docx`.
3. **Delivery Gate**: Route to the selected template skill first to produce the structural blueprint, then invoke the engine skill (`docx` or `pdf`) to render and verify visual previews.
