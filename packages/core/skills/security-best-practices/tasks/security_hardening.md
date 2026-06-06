# Software Security Hardening Playbook

1. **Input Validation**: Validate all untrusted inputs with strict schemas before processing.
2. **Parameterized Queries**: Never concatenate SQL strings; use parameterized query bindings.
3. **CSP Headers**: Enforce strict Content Security Policy headers on all web views.
4. **Secret Management**: Inject credentials via environment variables; never commit secrets.

## Application Security Hardening Playbook

### 1. Boundary Input Validation
- Validate all incoming JSON requests with strict schemas (Zod/Pydantic) with `strip` or `strict` mode.
- Sanitize HTML inputs using DOMPurify before rendering in browser contexts.

### 2. SQL & Command Injection Defenses
- Parameterize all database queries. Never use string templates or concatenation in SQL.
- Avoid passing user inputs to child processes (`exec`); use sanitized argument arrays (`execFile`).

### 3. HTTP Security Headers
- Enforce `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Strict-Transport-Security`, and `X-Frame-Options: DENY`.
