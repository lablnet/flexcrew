---
name: template-system-design
description: Author comprehensive software system architecture documents, API specifications, component boundaries, database schemas, and scalability decisions. Use when designing architectures.
agents: [coding, cowork]
---

# System Design Document (SDD) Template Skill

Use this skill when asked to author a production-grade software architecture specification.

## Standard Document Architecture

```markdown
# SYSTEM ARCHITECTURE SPECIFICATION: [Project Name]

**Document Version:** 1.0.0  
**Author(s):** [Engineering Team / Architect]  
**Status:** [Draft / Under Review / Approved]  
**Last Updated:** [YYYY-MM-DD]  

---

## 1. Context, Scope & Goals

### 1.1 Problem Statement
- What user, business, or infrastructural problem does this system solve?
- What are the current architectural bottlenecks or failure modes?

### 1.2 System Goals & Non-Goals
- **In Scope (Goals)**:
  - Real-time event ingestion at 50,000 requests/sec.
  - Sub-100ms p99 query latency for dashboard reporting.
  - Automated horizontal scaling and multi-region failover.
- **Out of Scope (Non-Goals)**:
  - Mobile client caching (handled in Phase 2).
  - Third-party webhook fan-out integrations.

---

## 2. Quantitative System Requirements & SLOs

| Dimension | Target Specification |
| :--- | :--- |
| **Throughput (Peak)** | 50,000 RPS Write, 10,000 RPS Read |
| **Latency SLO** | p50 < 25ms, p95 < 60ms, p99 < 120ms |
| **Availability Target**| 99.99% ("Four Nines" - < 52 mins downtime/year) |
| **Data Retention** | 30 days hot storage (Redis/Postgres), 7 years cold (S3/Parquet) |
| **Consistency Model** | Strong consistency on accounting ledgers; Eventual on search indices |

---

## 3. High-Level Architecture & Component Topology

```mermaid
flowchart TD
    Client[Web & Mobile Clients] -->|HTTPS / TLS 1.3| CDN[Cloudflare CDN & Edge Shield]
    CDN -->|Load Balanced| Gateway[Kong API Gateway & Auth Guard]
    Gateway -->|gRPC| Ingest[Ingestion Service Cluster]
    Ingest -->|Partitioned Stream| Kafka[Apache Kafka Event Bus]
    Kafka --> StreamWorker[Real-Time Analytics Consumer]
    Kafka --> PersistWorker[Database Persistence Consumer]
    PersistWorker --> PrimaryDB[(PostgreSQL Primary Ledger)]
    StreamWorker --> Cache[(Redis Cluster)]
```

---

## 4. Component Deep Dives & Data Contracts

### 4.1 Ingestion Service
- **Responsibilities**: Authentication validation, payload sanitization, rate-limiting, and producing to Kafka.
- **Protocol**: HTTP/2 & gRPC.

### 4.2 Data Model & Storage Schema
```sql
CREATE TABLE account_ledger_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id UUID NOT NULL REFERENCES accounts(id),
    amount_minor_units BIGINT NOT NULL,
    currency VARCHAR(3) NOT NULL,
    entry_type VARCHAR(16) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_ledger_account_time ON account_ledger_entries (account_id, created_at DESC);
```

---

## 5. Failure Modes, Redundancy & Resiliency
- **Database Failover**: Automated Aurora/PostgreSQL multi-AZ failover with read-replica promotion (<30s RTO).
- **Backpressure & Circuit Breaking**: Exponential backoff with jitter on downstream RPCs; drop shedder on ingestion queues at 90% buffer capacity.
- **Idempotency**: All mutating requests require an `Idempotency-Key` HTTP header cached in Redis for 24 hours.

---

## 6. Security, Compliance & Observability
- **Security**: Zero Trust mTLS between internal microservices. AES-256 GCM encryption at rest; TLS 1.3 in transit.
- **Metrics & Tracing**: OpenTelemetry traces propagated via W3C headers to Jaeger/Datadog. Key alerts on p99 latency spikes and dead-letter queue growth.
```

## Template contract

This package is an authoring blueprint and sample brief, not a pre-rendered Office file. Read `references/blueprint.md` and `examples/sample_brief.md`, then load the target format skill before generation. Treat sample content as illustrative; never present it as user data.

Use the user's facts, preserve missing values as clearly marked placeholders, and verify all financial units, dates, formulas, and citations. Render and inspect final Office/PDF output; a text outline is insufficient. Deliver the final requested file separately from QA previews.
