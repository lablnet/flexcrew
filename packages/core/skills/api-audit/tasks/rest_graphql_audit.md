# REST & GraphQL API Audit Playbook

Step-by-step procedure for auditing production APIs against RFC 9110, GraphQL best practices, and enterprise security gates.

---

## Phase 1: RESTful URI & Resource Structure
1. **Resource Modeling**: Ensure all paths represent collections or individual entity instances using plural nouns (`/api/v1/projects/{projectId}/tasks`).
2. **Action Modeling**: For state-transition actions that do not map to pure CRUD (e.g. archiving, activating, publishing), use standardized sub-actions or state mutations via `POST /api/v1/invoices/{id}/void`.
3. **HTTP Methods & Idempotency**:
   - `GET`: Must be side-effect free and cacheable.
   - `PUT`: Full resource replacement. Must be idempotent.
   - `PATCH`: Partial updates. Support JSON Merge Patch (`application/merge-patch+json`) or JSON Patch (`application/json-patch+json`).
   - `POST`: Non-idempotent creation. Ensure mutation endpoints support `Idempotency-Key` headers.

---

## Phase 2: GraphQL Schema & Security Controls
1. **Query Complexity & Depth Limiting**:
   - Verify that GraphQL servers enforce a maximum query depth (typically ≤ 7 levels) to prevent malicious recursive nested queries (`user { friends { friends { friends ... } } }`).
   - Implement query cost analysis (e.g. graphql-cost-analysis) rejecting queries exceeding budget (e.g. > 1000 cost points).
2. **Pagination Standards**:
   - Enforce Relay-style cursor pagination (`first`, `after`, `edges`, `node`, `pageInfo`) or offset-limit pagination with a hard cap (`first: 100` max).
3. **Introspection Production Hardening**:
   - Ensure GraphQL introspection queries (`__schema`, `__type`) are disabled in production to avoid leaking unreleased schema definitions and administrative mutations.

---

## Phase 3: Authentication, Authorization & Status Code Audit
- Verify tenant boundary scoping on every DB lookup (`WHERE id = :id AND org_id = :current_user_org`).
- Ensure no stack traces or SQL syntax errors leak in 500 error responses.
