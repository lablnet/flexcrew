# Architecture Decision Record (ADR) Authoring Playbook

Protocol for capturing significant architectural choices, technical trade-offs, and design rationale.

---

## 1. When to Write an ADR
An ADR must be authored whenever a decision:
- Alters system boundaries or cross-service communication protocols.
- Introduces or removes a foundational library, framework, or database technology.
- Incurs significant trade-offs (e.g. favoring latency over consistency, choosing event sourcing over relational CRUD).
- Establishes a precedent that impacts future engineering conventions.

---

## 2. ADR Lifecycle States
- **Proposed**: Under review by engineering stakeholders; open for critique.
- **Accepted**: Decision ratified and actively being implemented.
- **Superseded**: Replaced by a subsequent ADR (must link to superseding ADR).
- **Rejected**: Decision evaluated and intentionally dismissed (rationale preserved).
- **Deprecated**: Decision no longer active due to architectural decommissioning.
