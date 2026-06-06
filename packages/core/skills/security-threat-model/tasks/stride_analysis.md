# STRIDE Threat Modeling Workshop Playbook

Step-by-step operational methodology for conducting architectural security threat modeling.

---

## Step 1: Deconstruct System Architecture
1. Map Data Flow Diagrams (DFD) identifying:
   - External entities (Users, Third-Party APIs, Webhooks).
   - Processes (Web Servers, Background Queue Workers, Microservices).
   - Data stores (Databases, S3 Buckets, Redis Caches).
   - Data flows (HTTP requests, gRPC calls, Kafka events).
2. Draw explicit **Trust Boundaries** (e.g. Internet vs VPC, Public API vs Internal Private Subnet).

---

## Step 2: Apply STRIDE Across Trust Boundaries
For every data flow crossing a trust boundary, evaluate:
- **Spoofing**: Can an attacker forge identities or replay auth tokens?
- **Tampering**: Can payload bodies or query parameters be altered in transit?
- **Repudiation**: Are critical actions logged with immutable timestamps and user IDs?
- **Information Disclosure**: Do API responses or error traces leak sensitive PII or internal IPs?
- **Denial of Service**: Can unauthenticated requests exhaust CPU, RAM, or connection pools?
- **Elevation of Privilege**: Can an authenticated regular user call administrative endpoints?

---

## Step 3: Mitigation & DREAD Prioritization
- Document security mitigations for every identified threat.
- Score threats using DREAD to establish implementation priority.
