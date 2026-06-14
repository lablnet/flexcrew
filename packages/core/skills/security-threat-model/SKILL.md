---
name: security-threat-model
description: Structured STRIDE threat modeling, attack surface mapping, DREAD risk quantification, and security mitigations for systems, APIs, and cloud services. Use when analyzing system architectures for security vulnerabilities, evaluating trust boundaries, or preparing security design reviews.
agents: [coding, review]
runtime: none
allowed-tools: [read_file, write_file, edit_file, text_search]
---

# Security Threat Modeling (STRIDE • DREAD) Skill

Provides a structured methodology for identifying, classifying, and mitigating security threats in software systems and cloud architectures before deployment.

---

## 1. The STRIDE Threat Classification

Every component crossing a trust boundary must be evaluated against all six STRIDE vectors:

| Threat | Security Property | Common Attack Vector | Architectural Mitigation |
|---|---|---|---|
| **S - Spoofing** | Authentication | Impersonating another user or microservice via forged token | Mutual TLS (mTLS), asymmetric JWT verification, FIDO2/WebAuthn |
| **T - Tampering** | Integrity | Modifying payloads in transit or altering database rows | HMAC signatures, TLS 1.3, DB write-ahead integrity checks |
| **R - Repudiation** | Non-repudiation | User denies performing an action (e.g. transfer) | Immutable, append-only tamper-evident audit logs with user/timestamp |
| **I - Information Disclosure** | Confidentiality | Data leakage through verbose errors, logs, or unencrypted storage | Strict secret redaction, encryption at rest (AES-256-GCM), minimal error payloads |
| **D - Denial of Service** | Availability | Exhausting server CPU, memory, or database connection pool | Adaptive rate limiting, request size limits, connection timeouts, circuit breakers |
| **E - Elevation of Privilege** | Authorization | Regular user escalating to admin (BFLA/IDOR) | Strict attribute-based or role-based access control (RBAC/ABAC) verified server-side |

---

## 2. Package Structure
- `tasks/stride_analysis.md`: Step-by-step threat modeling workshop procedure.
- `references/dread_scoring.md`: Quantitative risk formula: $	ext{Score} = rac{D + R + E + A + D}{5}$.
