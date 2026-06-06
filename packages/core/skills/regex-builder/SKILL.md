---
name: regex-builder
description: Construct, optimize, explain, and test regular expressions with strict protection against Catastrophic Backtracking (ReDoS). Use when authoring complex pattern matches, validating input strings, or parsing custom text protocols.
agents: [coding]
runtime: python
allowed-tools: [read_file, write_file, edit_file, run_skill_script]
---

# Regular Expression Architecture & ReDoS Prevention Skill

Guides the construction of performant, readable, and secure regular expressions across JavaScript, Python, and Go flavors.

---

## 1. ReDoS Prevention Commandments

1. **Avoid Nested Quantifiers**:
   - Never write patterns like `(a+)+`, `(a|b+)+`, or `(x*)*`. These lead to $O(2^n)$ exponential time complexity when matching against invalid inputs.
2. **Use Atomic Grouping or Possessive Quantifiers**:
   - Where supported, lock matched tokens to prevent back-tracking engine loops.
3. **Anchor Patterns Explicitly**:
   - Always use `^` (start) and `$` (end) when validating exact input tokens (e.g. UUIDs, emails, phone numbers).

---

## 2. Package Structure
- `tasks/regex_construction.md`: Construction, testing, and optimization playbook.
- `references/regex_cheatsheet.md`: Standard RFC regex patterns (UUIDv4/v7, ISO dates, emails, SemVer).
