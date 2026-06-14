---
name: deploy
description: Automated preflight deployment validation, zero-downtime release sequencing, and rollback runbooks for web apps and cloud services (Vercel, Netlify, Cloudflare, AWS, Kubernetes). Use when asked to deploy applications, configure release pipelines, verify staging builds, or plan zero-downtime database migrations.
agents: [coding]
runtime: none
allowed-tools: [read_file, write_file, edit_file, text_search]
---

# Production Deployment & Zero-Downtime Release Skill

This skill governs preflight verification, rollout execution, and rollback strategies for web applications, APIs, and microservices across cloud hosting providers.

---

## 1. Zero-Downtime Deployment Commandments

1. **Decouple Database Migrations from Code Releases**:
   - Never run breaking column renames or table drops in the same release as code deployment.
   - Always execute **Expand and Contract**:
     - *Phase 1 (Expand)*: Add new column as nullable; deploy code that dual-writes to both old and new columns.
     - *Phase 2 (Backfill)*: Backfill historical records asynchronously.
     - *Phase 3 (Switch)*: Point read queries to new column.
     - *Phase 4 (Contract)*: Drop old column in a subsequent release.

2. **Automated Preflight Gates**:
   - Zero compilation errors (`tsc --noEmit`).
   - 100% unit and integration tests passing.
   - Security audit: No high/critical vulnerabilities (`pnpm audit`).
   - All production environment variables verified present in deployment target.

3. **Canary & Phased Traffic Shifting**:
   - Shift 5% of traffic to the new release; monitor error rates (HTTP 5xx) and P99 latency for 10 minutes.
   - Automatically abort and route 100% traffic back to previous stable replica if error rate exceeds 0.5%.

---

## 2. Package Structure
- `tasks/preflight_checklist.md`: Step-by-step pre-deployment checklist.
- `references/rollback_runbook.md`: Instant rollback runbook and incident response actions.

## Scope and routing

Use this skill for an explicitly requested deployment workflow. Use `deployment-checklist` for a read-only readiness assessment. Inspect the actual provider and project commands first; rollout thresholds are examples to adapt to the service SLO. Do not claim an automated rollback or deployment exists merely because this guide describes one.
