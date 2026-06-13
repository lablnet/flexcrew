# OWASP API Security Top 10 (2023) Vulnerability & Remediation Guide

This guide details the top 10 security vulnerabilities found in enterprise REST and GraphQL APIs, along with architectural remediation patterns.

---

## 1. API1:2023 Broken Object Level Authorization (BOLA / IDOR)
- **Vulnerability**: An authenticated user modifies resource identifiers in the URL (e.g. `/api/v1/invoices/1042` -> `/api/v1/invoices/1043`) and accesses records belonging to another tenant.
- **Remediation**: Always enforce tenant boundary scoping on database queries: `WHERE id = :id AND org_id = :current_user_org`. Use UUIDv7 or prefixed IDs (`inv_01H...`) rather than sequential integers.

## 2. API2:2023 Broken Authentication
- **Vulnerability**: Attackers exploit weak JWT signing, missing token expiry (`exp`), or lack of token revocation.
- **Remediation**: Use asymmetric signing algorithms (RS256/Ed25519). Store tokens in `HttpOnly; Secure; SameSite=Lax` cookies. Reject `alg: none`.

## 3. API3:2023 Broken Object Property Level Authorization (Mass Assignment)
- **Vulnerability**: Controllers deserialize incoming request JSON directly into ORM entities without property whitelisting, allowing callers to set `role: "admin"` or `is_verified: true`.
- **Remediation**: Enforce strict DTOs (Data Transfer Objects) using Zod or Pydantic with strict field whitelisting.

## 4. API4:2023 Unrestricted Resource Consumption
- **Vulnerability**: Endpoints lack query pagination caps or payload size limits, allowing attackers to trigger denial of service via `SELECT *` on millions of records.
- **Remediation**: Enforce hard pagination limits (`max_limit = 100`). Enforce payload size limits (e.g. 100KB for JSON, 10MB for multipart).

## 5. API5:2023 Broken Function Level Authorization (BFLA)
- **Vulnerability**: Sensitive administrative endpoints (`/admin/users`) are hidden in the UI but accessible directly via API calls without administrative privilege verification.
- **Remediation**: Enforce role-based access control (RBAC) middleware explicitly on every administrative route.

## 6. API6:2023 Server-Side Request Forgery (SSRF)
- **Vulnerability**: An endpoint accepts arbitrary user-supplied URLs (e.g. for webhooks or image fetching) and requests internal cloud metadata services (`http://169.254.169.254/`).
- **Remediation**: Validate destination IP addresses against RFC 1918 private subnets and cloud metadata ranges before making outbound HTTP requests.

## 7. API7:2023 Security Misconfiguration
- **Vulnerability**: Production servers leak internal stack traces, database schema details, or overly permissive CORS (`Access-Control-Allow-Origin: *` with credentials).
- **Remediation**: Catch unhandled exceptions and return sanitized RFC 7807 Problem Details. Configure strict CORS origin whitelists.

## 8. API8:2023 Lack of Protection from Automated Threats
- **Vulnerability**: Missing rate limiting on sensitive authentication, registration, or checkout flows allows automated bot credential stuffing.
- **Remediation**: Deploy sliding-window rate limiting (e.g. Redis leaky bucket) per IP and per user account.

## 9. API9:2023 Improper Inventory Management
- **Vulnerability**: Deprecated `/v1/` endpoints remain online unmonitored with known vulnerabilities while `/v2/` is active.
- **Remediation**: Audit API inventories continuously; decommission unmaintained endpoints with HTTP `Sunset` and `Deprecation` headers (RFC 8594).

## 10. API10:2023 Unsafe Consumption of APIs
- **Vulnerability**: Blindly trusting data received from third-party vendor APIs without sanitization.
- **Remediation**: Treat all external API payloads as untrusted user input; validate against strict schemas before storing or rendering.
