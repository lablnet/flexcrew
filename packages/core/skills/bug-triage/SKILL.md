---
name: bug-triage
description: Systematically reproduce, isolate, classify, and document software bug reports with severity, root-cause analysis, and regression tests.
agents: [coding, test-runner]
---

# Bug Triage & Root Cause Analysis Skill

Triage reported defects, assess business impact, and write reproducible bug reports.

## Severity Classification Rubric
- `P0 / Critical`: Data loss, security breach, total service outage, or blocking payment workflows. Immediate hotfix required (<2 hours).
- `P1 / High`: Core feature broken with no viable workaround; major customer segment impacted. Fix within 24 hours.
- `P2 / Medium`: Non-critical functionality defect; viable workaround exists. Normal sprint cycle fix.
- `P3 / Low`: Minor cosmetic flaw, typo, or edge-case inconvenience.

## Standard Bug Report Architecture

```markdown
# [P1] Bug Report: [Concise Description of Symptom]

**Reported By:** [Name/System]  
**Environment:** [Production / Staging / v1.4.2]  
**Component:** [Auth / Ingestion / Billing]  
**Severity:** P1 (High)  

---

### 1. Summary of Defect
Clear, unambiguous description of what failed and who is affected.

### 2. Steps to Reproduce
1. Navigate to `/api/v1/checkout`
2. Submit payload with `currency: "EUR"` and decimal price
3. Observe `500 Internal Server Error` response

### 3. Expected vs. Actual Behavior
- **Expected**: HTTP 200 with completed transaction receipt.
- **Actual**: HTTP 500 with unhandled `TypeError: Cannot read property 'minor_units' of undefined`.

### 4. Root Cause Analysis (RCA)
- Code pointer: `src/services/billing.ts:142`
- Root cause: Missing null check when third-party provider omits optional discount metadata.

### 5. Recommended Remediation & Regression Test
- Proposed fix snippet.
- New unit test case covering the exact payload failure.
```
