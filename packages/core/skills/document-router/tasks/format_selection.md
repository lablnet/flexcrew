# Document Format Selection & Routing Playbook

Operational guide for evaluating user document requests and routing them to the optimal file format and template skill.

---

## 1. Document Format Decision Hierarchy

### 1. Microsoft Word (.docx)
- **When to Choose**:
  - The document requires collaborative multi-party editing, tracked redline revisions, or reviewer comments.
  - The user requests formal business proposals, statements of work, executive strategy memos, or corporate letterhead.
  - The document requires dynamic content controls or accessible table hierarchies.
- **Target Engine**: Invoke `docx` skill, optionally pairing with `template-strategy-memo`, `template-system-design`, or `template-proposal-sow`.

### 2. Portable Document Format (.pdf)
- **When to Choose**:
  - The document requires locked, publication-ready vector layout with guaranteed cross-device visual fidelity.
  - The user requests formal academic papers, certified reports, printable brochures, or completed fillable forms.
- **Target Engine**: Invoke `pdf` skill, pairing with ReportLab programmatic generation or form-filling tools.

### 3. Markdown (.md)
- **When to Choose**:
  - Developer documentation, READMEs, Architecture Decision Records (ADRs), or inline code artifacts.
- **Target Engine**: Generate clean markdown directly.
