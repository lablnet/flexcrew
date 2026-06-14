---
name: deployment-checklist
description: Institutional production readiness audit covering infrastructure resilience, observability, secrets management, load testing, and disaster recovery. Use before launching major features, promoting applications to production, or auditing architectural readiness.
agents: [coding, review]
runtime: none
allowed-tools: [read_file, write_file, edit_file, text_search]
---

# Production Readiness & Deployment Checklist Skill

Provides an exhaustive, institutional audit gate verifying that a software system is resilient, secure, observable, and ready to withstand production scale.

---

## 1. Readiness Audit Categories

1. **Observability & Alerting**:
   - Structured JSON logging with trace ID propagation across all microservices.
   - Automated alerts for P99 latency > SLO, error rate > 1%, disk utilization > 80%.
   - Synthetic health check endpoint (`/healthz` or `/livez`) checking downstream DB connectivity.

2. **Security & Secrets**:
   - Zero hardcoded API keys, tokens, or passwords in source control or Docker images.
   - Principle of least privilege enforced on service accounts and database roles.
   - Rate limiting active on all authentication and public mutation endpoints.

3. **Resilience & Fault Tolerance**:
   - Circuit breakers configured for external API calls (prevent cascading connection pool exhaustion).
   - Auto-scaling policies configured with maximum scaling caps to prevent budget blowouts.
   - Multi-AZ database deployment with automated daily snapshots and point-in-time recovery (PITR).

---

## 2. Package Structure
- `tasks/production_readiness.md`: Complete audit questionnaire and gate sign-off sheet.
- `references/readiness_gates.md`: Gate 1 (Code/Security), Gate 2 (Scale/Perf), Gate 3 (Operations/SRE).

## Scope and routing

Use this skill to assess readiness and return evidence, gaps, and prioritized actions. Use `deploy` when the user requests rollout execution. Scale recommendations to the actual service: multi-AZ, autoscaling, and circuit breakers are context-dependent, not universal requirements.
