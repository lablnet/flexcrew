# Readiness Gates

- Gate 1: Security and vulnerability scan clear.
- Gate 2: Load testing at 2x peak capacity.
- Gate 3: SLO/alerting monitors verified active.

## Architectural Readiness Gate Definitions

- **Gate 1: Code & Security Standards**:
  - 100% test pass rate on main branch.
  - No high/critical dependencies in CVE vulnerability audit.
  - Secret scanning confirms zero committed tokens or private keys.
- **Gate 2: Scale & Performance**:
  - Load testing validates 2x peak historical throughput at < 200ms P95 latency.
  - Database query execution plans audited for all new endpoints; no unindexed sequential scans.
- **Gate 3: Operational Support**:
  - SRE on-call rotation established with documented escalation paths.
  - Disaster recovery (DR) backup verified restorable within 1 hour RTO (Recovery Time Objective).
