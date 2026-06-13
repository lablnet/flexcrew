---
name: api-audit
description: Rigorous security, architectural, and RFC compliance auditing of RESTful, GraphQL, and RPC APIs. Use when reviewing API designs, auditing endpoints for OWASP API Security vulnerabilities (BOLA, BFLA, mass assignment, rate limits), verifying HTTP status codes and headers, checking idempotency keys, or evaluating OpenAPI schemas.
agents: [coding, review, cowork]
runtime: none
allowed-tools: [read_file, write_file, edit_file, text_search]
---

# API Design & Security Audit Skill (REST • GraphQL • RPC)

This skill provides an institutional-grade protocol for auditing API interfaces against **RFC 9110 (HTTP Semantics)**, **OWASP API Security Top 10 (2023)**, and enterprise API design standards.

---

## 1. Architectural Checklist & RFC Standards

### 1. Resource Modeling & URI Structure (RFC 9110)
- **Plural nouns for collections**: `/api/v1/workspaces`, `/api/v1/invoices` (never verbs `/api/getInvoices` or `/api/deleteUser`).
- **Hierarchical nesting**: Max 2 levels of nesting (`/api/v1/teams/{teamId}/members/{memberId}`). Deeper relations should be accessed via top-level filters: `/api/v1/comments?task_id={taskId}`.
- **Kebab-case paths and snake_case queries**: `/api/v1/tax-documents?include_archive=true`.
- **HTTP Method Semantics**:
  - `GET`: Safe, idempotent, cached. No request body mutations.
  - `POST`: Non-idempotent resource creation or complex processing.
  - `PUT`: Full resource replacement. Idempotent.
  - `PATCH`: Partial resource modification (JSON Merge Patch RFC 7396 or JSON Patch RFC 6902).
  - `DELETE`: Resource removal. Idempotent.

### 2. HTTP Status Code Discipline
Every endpoint must return accurate, non-ambiguous status codes:

| Code | Meaning | Mandatory Headers & Response Shape |
|---|---|---|
| **200 OK** | Successful read or sync mutation | Response body containing entity. |
| **201 Created** | Entity created | `Location` header pointing to new resource URI + entity payload. |
| **202 Accepted** | Async job queued | `Location` pointing to status polling endpoint or task ID. |
| **204 No Content** | Successful deletion / void mutation | Zero response body (Content-Length: 0). |
| **400 Bad Request** | Malformed JSON or syntax failure | Structured error payload with message. |
| **401 Unauthorized** | Missing or expired auth token | `WWW-Authenticate` challenge header. |
| **403 Forbidden** | Authenticated user lacks permission scope | Explanatory code (e.g. `INSUFFICIENT_PERMISSIONS`). |
| **404 Not Found** | Resource or route does not exist | Safe message (do not leak internal system architecture). |
| **409 Conflict** | State collision or unique constraint | Details on conflicting attribute or current revision. |
| **422 Unprocessable** | Syntactically valid JSON failing business rules | Array of field-level validation errors (`field`, `code`, `message`). |
| **429 Too Many Req** | Rate limit quota exceeded | `Retry-After: <seconds>`, `X-RateLimit-Reset`. |

---

## 2. OWASP API Security Top 10 Audit Gate

Audit every endpoint against the 10 critical security vectors:

1. **API1:2023 Broken Object Level Authorization (BOLA / IDOR)**:
   - Does every query enforce tenant ownership (`WHERE id = :id AND org_id = :current_user_org`)?
   - Reject sequential auto-increment integer IDs in public APIs; require UUIDv7 or prefixed IDs (`usr_01H...`).
2. **API2:2023 Broken Authentication**:
   - Verify JWT signatures, algorithm pinning (`RS256`, reject `none`), expiration (`exp`), and revocation checks.
3. **API3:2023 Broken Object Property Level Authorization (Mass Assignment)**:
   - Does the controller bind incoming JSON directly into an ORM entity?
   - Strict DTO / Zod / Pydantic schema validation must whitelist writeable fields (prevent patching `role="admin"` or `is_verified=true`).
4. **API4:2023 Unrestricted Resource Consumption**:
   - Every collection endpoint must enforce bounded pagination (`limit`, `max_limit=100`, `cursor`). Unbounded `SELECT *` is a Blocker.
   - Enforce payload size limits on requests (e.g. `10mb` max on file uploads, `100kb` on JSON payloads).
5. **API5:2023 Broken Function Level Authorization (BFLA)**:
   - Are administrative routes (`/admin/...`) strictly protected by RBAC middleware, or merely hidden in client UI?
6. **API6:2023 Server-Side Request Forgery (SSRF)**:
   - Endpoints accepting webhooks or external URLs must validate destination IP against a private IP blocklist (`10.0.0.0/8`, `127.0.0.1`, `169.254.169.254`).
7. **API7:2023 Security Misconfiguration**:
   - Strict CORS configuration (never `Access-Control-Allow-Origin: *` with credentials).
   - Security headers: `X-Content-Type-Options: nosniff`, `Strict-Transport-Security`.
8. **API8:2023 Lack of Protection from Automated Threats**:
   - Authentication, password reset, and sensitive mutations must have adaptive rate limiting.
9. **API9:2023 Improper Inventory Management**:
   - Deprecated `/v1/` routes must be monitored, versioned, and sun-setted with `Sunset` and `Deprecation` HTTP headers (RFC 8594).
10. **API10:2023 Unsafe Consumption of APIs**:
    - Verify timeouts, TLS validation, and circuit breakers on downstream microservice dependencies.

---

## 3. Package Structure & Sub-Playbooks

- **Tasks**:
  - `tasks/rest_graphql_audit.md`: Step-by-step audit playbook with evaluation templates.
- **References**:
  - `references/owasp_api_top10.md`: Detailed breakdown of each OWASP vulnerability with code examples and exploits.

---

## 4. Standard Error Response Shape (RFC 7807 / Problem Details)

All error responses should conform to RFC 7807 Problem Details format:

```json
{
  "type": "https://api.flexcrew.io/errors/validation-failed",
  "title": "Unprocessable Entity",
  "status": 422,
  "detail": "The payload contained 2 invalid fields.",
  "instance": "/api/v1/invoices/inv_9981",
  "invalid_params": [
    {
      "name": "currency",
      "reason": "Must be an ISO-4217 three-letter code (e.g. USD, EUR, GBP)."
    },
    {
      "name": "due_date",
      "reason": "Due date cannot be in the past."
    }
  ]
}
```
