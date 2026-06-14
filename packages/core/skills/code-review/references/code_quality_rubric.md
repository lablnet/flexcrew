# Engineering Code Quality & Review Grading Rubric

Standard evaluation tiers for assessing code submissions and determining PR approval states.

---

## Tier S: Exceptional (Exemplary Architecture)
- **Design**: Implements clean SOLID patterns, optimal time/space complexity, high cohesion, and low coupling.
- **Testing**: 100% meaningful test coverage including edge cases, boundary conditions, and property tests.
- **Documentation**: Lucid, self-documenting naming; inline comments explain non-obvious domain decisions; zero commented-out code.
- **Outcome**: Immediate Approval with commendation.

## Tier A: Production-Ready (Approved with Minor Nits)
- **Design**: Clean, maintainable, straightforward implementation adhering to project conventions.
- **Testing**: Comprehensive happy-path and error-path unit test coverage.
- **Safety**: Robust error handling, strict type safety, zero linter warnings.
- **Outcome**: Approval; non-blocking suggestions may be addressed in follow-up.

## Tier B: Needs Work (Changes Requested)
- **Issues Present**:
  - Missing tests for critical branches or error states.
  - Inefficient query patterns (e.g. N+1 queries in loops).
  - Vague naming, deep nesting (> 4 levels), or duplicated logic violating DRY.
  - Missing boundary checks on user inputs.
- **Outcome**: Request Changes with specific, actionable remediation guidance and code suggestions.

## Tier C: Reject (Architectural Violation / Critical Defect)
- **Issues Present**:
  - Unsanitized inputs risking SQL injection, XSS, or RCE.
  - Hardcoded production secrets or private keys.
  - Fundamental violation of system boundaries (e.g. importing backend persistence models directly into frontend UI).
  - Memory leaks or race conditions causing data corruption.
- **Outcome**: Reject with clear architectural debrief.
