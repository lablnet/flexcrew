---
name: architecture-decision-record
description: Document software architecture and technical decisions using the standardized Architecture Decision Record (ADR) framework (Context, Decision, Consequences).
agents: [coding]
---

# Architecture Decision Record (ADR) Skill

Record significant architectural decisions with clarity, context, and long-term consequence tracking.

## Standard ADR Architecture

```markdown
# ADR-[NUMBER]: [Short Title: e.g. Adopt PostgreSQL for Accounting Ledger]

**Status:** [Proposed | Accepted | Superseded by ADR-XXX | Deprecated]  
**Date:** [YYYY-MM-DD]  
**Author(s):** [Lead Architect / Team]  
**Deciders:** [Engineering Leadership]  

---

## 1. Context & Problem Statement
Describe the technical, business, or operational situation that forced this decision.
- What forces are at play (throughput, latency, consistency, developer velocity, operational complexity)?
- What were the limitations of the existing setup?

---

## 2. Decision
State the exact technical choice made in active voice:
> "We will use PostgreSQL with row-level locking for the core financial ledger, rather than an eventual-consistency document store."

---

## 3. Options Considered & Trade-Offs

| Option | Pros | Cons | Decision |
| :--- | :--- | :--- | :--- |
| **A: PostgreSQL** | Strong ACID, mature tooling | Requires active connection pool tuning | **ACCEPTED** |
| **B: MongoDB** | Rapid schema flexibility | Lacks cross-collection transactions | REJECTED |
| **C: DynamoDB** | Zero-ops scaling | Complex secondary indexes for reconciliation | REJECTED |

---

## 4. Consequences & Operational Impact
- **Positive Impacts**: Guaranteed balance consistency, standard SQL reporting, proven backup/restore tooling.
- **Negative Impacts & Trade-Offs**: Requires connection pool management (e.g. PgBouncer); vertical scaling constraints at extreme scale.
- **Compliance & Security**: Enables straightforward SOC2 audit trail via write-ahead logging.
```
