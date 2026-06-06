# Contract-First API Design

Designing complete OpenAPI 3.1 specifications before writing backend code.

## Contract-First API Design Methodology

### Phase 1: Domain Entity & Resource Modeling
1. Identify primary aggregates and resources using plural nouns (`/api/v1/workspaces`).
2. Design component schemas under `#/components/schemas/` with strict types, formats (`uuid`, `date-time`, `email`), and regex patterns.

### Phase 2: Operations & Error Responses
1. Define HTTP methods (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`) with precise requestBody schemas.
2. Enforce RFC 7807 Problem Details error responses for all error statuses (400, 401, 403, 404, 409, 422, 500).

### Phase 3: Contract Validation & Mock Generation
1. Validate OAS document with Spectral linter to ensure zero style and schema violations.
2. Generate mock server (Prism) to unblock frontend engineering prior to backend completion.
