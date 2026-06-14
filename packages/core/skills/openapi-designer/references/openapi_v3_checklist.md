# OpenAPI v3.1 Checklist

- Consistent URI naming (plural nouns).
- Comprehensive HTTP status codes (200, 201, 400, 401, 403, 404, 409, 500).
- Strict schema definitions with error payload shapes.

## OpenAPI 3.1 Quality Assurance Checklist
- [ ] Every path has explicit `operationId`, `summary`, and `description`.
- [ ] Plural resource naming (`/workspaces`, `/datasets`).
- [ ] Request bodies have `required: true` and `additionalProperties: false`.
- [ ] Error responses conform to RFC 7807 Problem Details.

### Security & Authentication Schemes
- [ ] Define `securitySchemes` for `BearerAuth` (JWT) or `ApiKeyAuth`.
- [ ] Explicitly map scopes to protected endpoints.
- [ ] Ensure public endpoints explicitly declare `security: []`.
