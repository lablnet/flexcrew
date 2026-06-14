---
name: security-best-practices
description: Enterprise software security hardening, secure-by-default coding patterns, input sanitization, CSP configuration, CORS policies, and secret management. Use when writing sensitive authentication flows, sanitizing external inputs, or auditing code against common vulnerabilities.
agents: [coding, review]
runtime: none
allowed-tools: [read_file, write_file, edit_file, text_search]
---

# Software Security Hardening & Secure-by-Design Skill

Establishes non-negotiable software security practices to safeguard applications against injection attacks, data leakage, and supply-chain vulnerabilities.

---

## 1. Core Security Commandments

1. **Never Trust User Input**:
   - Sanitize and validate all untrusted inputs at boundary controllers using strict schemas (e.g., Zod, Pydantic).
   - Parameterize all SQL/database queries. String concatenation in queries is an instant blocker.
2. **Content Security Policy (CSP)**:
   - Configure strict CSP headers (`script-src 'self'`, `object-src 'none'`, `base-uri 'self'`).
   - Disallow `unsafe-inline` and `unsafe-eval`.
3. **Defense in Depth**:
   - Employ multiple independent validation layers. Never rely solely on client-side validation.
4. **Secrets Hygiene**:
   - Never commit `.env` files, API tokens, or SSH keys. Use environment variable injection and secret managers.

---

## 2. Package Structure
- `tasks/security_hardening.md`: Step-by-step application hardening checklist.
- `references/secure_coding_standards.md`: Code snippets demonstrating secure auth, sanitization, and session management.
