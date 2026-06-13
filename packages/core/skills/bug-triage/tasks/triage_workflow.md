# Bug Triage & Defect Classification Playbook

Operational protocol for ingesting, validating, reproducing, and prioritizing software bugs.

---

## Step 1: Ingestion & Verification
1. **Completeness Check**: Ensure report includes:
   - Environment (OS, browser version, client runtime, app version).
   - Expected vs Actual behavior.
   - Minimal reproduction steps.
   - Screenshots, screen recordings, or network HAR logs.
2. **Deduplication**: Search existing open issues and incident tickets to prevent duplicates.

## Step 2: Minimal Reproduction
- Create an isolated test case or script replicating the defect.
- If defect cannot be reproduced, request specific clarifying telemetry from the reporter.

## Step 3: Severity Assignment & Routing
- Assign P0 through P3 priority using the Severity & SLA Matrix.
- Identify owning service team and assign ticket.
