# Comprehensive Pull Request Code Review Checklist

Use this structured inspection checklist when reviewing pull requests for production systems.

---

## 1. Correctness, Logic & Architecture
- [ ] **Contract Integrity**: Does the code accurately fulfill the specifications and acceptance criteria without scope creep?
- [ ] **Null & Undefined Safety**: Are all optional properties, nullable database fields, and array lookups guarded against `TypeError: Cannot read property of undefined`?
- [ ] **Boundary Conditions**: Are edge cases handled? (Empty arrays, single-item collections, integer overflow, 0-value limits, Leap years, timezone offsets).
- [ ] **Clean Architecture & Separation of Concerns**: Is business domain logic decoupled from UI markup, controller endpoints, and persistence layers?
- [ ] **Concurrency & Race Conditions**: Are async operations properly awaited? Are shared mutable states protected against race conditions or deadlock?

---

## 2. Security & Defensive Engineering
- [ ] **No Unsanitized Inputs**: Are all SQL, shell, and HTML operations parameterized to prevent SQL injection, command injection, and XSS?
- [ ] **Authorization Boundaries**: Does the endpoint enforce tenant isolation and permission scopes before reading or mutating entities?
- [ ] **Zero Hardcoded Secrets**: Ensure no API keys, private certificates, or JWT secrets are committed in source code or test fixtures.
- [ ] **Safe Serialization**: Are sensitive attributes (passwords, hashes, PII, session tokens) stripped before serializing JSON responses?

---

## 3. Performance & Resource Consumption
- [ ] **Database Query Efficiency**: Are there any N+1 query patterns inside loops? Are queries using appropriate composite indexes?
- [ ] **Memory & Resource Leakage**: Are event listeners, database connections, web sockets, and child processes cleanly closed in teardown/cleanup blocks?
- [ ] **Payload Minimization**: Does the endpoint return only necessary fields rather than serializing giant unindexed objects?

---

## 4. Test Coverage & Verifiability
- [ ] **Unit Tests Present**: Does every new branch or conditional flow have accompanying unit tests following Arrange-Act-Assert (AAA)?
- [ ] **Deterministic Tests**: Are tests independent of clock time, execution order, and network availability?
- [ ] **Regression Guard**: Does a bug-fix PR include a reproduction test that failed prior to the patch and passes with it?
