# Bug Severity Classification & SLA Response Matrix

| Priority | Definition | Impact Scope | First Response | Target Resolution |
|---|---|---|---|---|
| **P0 - Critical Outage** | Core service down; data corruption in progress; security vulnerability actively exploitable. | System-wide or critical path blocked for > 10% of users. | 15 Minutes | < 4 Hours (Continuous incident bridge) |
| **P1 - Major Defect** | Key feature broken with no viable workaround; severe performance degradation. | Significant customer cohort impacted in production. | 1 Hour | < 24 Hours |
| **P2 - Moderate Defect** | Feature degraded but functional workaround exists; non-critical edge case. | Partial user cohort impacted; core operations continue. | 1 Business Day | Next scheduled release / sprint |
| **P3 - Minor / Cosmetic** | Visual glitch, alignment defect, typographical error, non-blocking friction. | Minimal impact on usability. | 3 Business Days | Product backlog |

## Incident Escalation Workflow
1. **P0 Triage Bridge**: Assemble engineering lead, on-call SRE, and product manager in `#incident-war-room`. Provide status updates every 30 minutes until mitigation.
2. **Post-Mortem Requirement**: Any P0 or P1 incident requires a blameless post-mortem document within 48 hours covering timeline, root cause, and preventative action items.
