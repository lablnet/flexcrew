# Test Pyramid Architecture & Distribution Standards

| Test Tier | Target Volume | Execution Speed | Isolation Level | Purpose |
|---|---|---|---|---|
| **Unit Tests** | 70% of test suite | < 10ms per test | 100% in-memory; mocked external dependencies | Verify core business logic, domain algorithms, boundary conditions, and edge cases. |
| **Integration Tests** | 20% of test suite | 100ms - 500ms per test | Real database (e.g. Testcontainers / SQLite), real schema | Verify ORM mappings, database constraints, multi-service transactions, and API contracts. |
| **End-to-End (E2E)** | 10% of test suite | 2s - 15s per test | Full headless browser or live HTTP server | Verify critical revenue paths (User registration, checkout, core workflow completion). |

## Test Distribution Guidelines
- 70% Unit tests (fast, isolated, in-memory).
- 20% Integration tests (database, persistence boundaries).
- 10% End-to-end tests (critical user journeys).
