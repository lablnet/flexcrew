---
name: openapi-designer
description: Contract-first REST API specification authoring in OpenAPI 3.1 (OAS 3.1) and JSON Schema. Use when designing API contracts before implementation, authoring request/response schemas, defining OAuth2/Bearer security schemes, or documenting endpoints.
agents: [coding]
runtime: none
allowed-tools: [read_file, write_file, edit_file, text_search]
---

# Contract-First OpenAPI 3.1 Design Skill

Governs the authoring and validation of clean, standardized OpenAPI 3.1 specifications.

---

## 1. OAS 3.1 Design Standards

1. **Reusability via `$ref` Components**:
   - Extract recurring data structures into `#/components/schemas/`.
   - Extract standard error responses (400, 401, 403, 404, 422, 500) into `#/components/responses/`.
2. **Strict Request Validation**:
   - Mark `additionalProperties: false` on payload objects to prevent mass-assignment exploits.
   - Explicitly define `required` arrays on objects.
3. **Discriminator Polymorphism**:
   - When returning multiple entity types in a union, use `discriminator.propertyName` for deterministic deserialization.

---

## 2. Package Structure
- `tasks/contract_first_design.md`: Step-by-step API contract design playbook.
- `references/openapi_v3_checklist.md`: Complete validation checklist for OAS 3.1 documents.
