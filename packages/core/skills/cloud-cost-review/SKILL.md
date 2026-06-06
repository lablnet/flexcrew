---
name: cloud-cost-review
description: Comprehensive cloud infrastructure cost audit, FinOps analysis, and waste reduction for AWS, GCP, and Azure. Use when asked to optimize cloud bills, analyze instance utilization, recommend reserved instances/savings plans, audit unattached storage, or structure Kubernetes resource requests.
agents: [coding, cowork]
runtime: none
allowed-tools: [read_file, write_file, edit_file, text_search]
---

# Cloud Infrastructure Cost Optimization (FinOps) Skill

This skill provides an institutional-grade protocol for auditing cloud infrastructure spending, identifying idle compute/storage waste, and restructuring cloud architectures for cost efficiency across AWS, GCP, and Azure.

---

## 1. FinOps Optimization Pillars

1. **Compute Rightsizing**:
   - Audit P95 CPU and RAM utilization over 14-day rolling windows.
   - Any compute instance with P95 CPU < 20% and memory < 30% is a rightsizing candidate.
   - Transition general-purpose instances (e.g. AWS `m5`, GCP `e2-standard`) to modern Graviton/ARM architectures (`m7g`, `t4g`) for immediate 20-40% price-performance gain.

2. **Storage Hygiene & Lifecycle Policies**:
   - Audit unattached EBS/persistent disk volumes and orphan snapshots older than 90 days.
   - Enforce automated S3/GCS lifecycle tiering: Standard -> Infrequent Access (30 days) -> Glacier/Archive (90 days) -> Expiration.
   - Convert gp2 volumes to gp3 (baseline 3000 IOPS, 20% cheaper).

3. **Commitment Models (Reserved Instances & Savings Plans)**:
   - Compute baseline steady-state load vs burst capacity.
   - Purchase 1-year or 3-year Compute Savings Plans for baseline consumption (target 70-80% coverage).
   - Use Spot/Preemptible instances for fault-tolerant batch workloads, CI/CD runners, and async queue workers.

4. **Network & Data Egress**:
   - Cross-AZ data transfer: colocating services in identical Availability Zones eliminates inter-AZ egress fees.
   - NAT Gateway costs: deploy VPC Endpoints (S3, DynamoDB, ECR) to route internal AWS traffic away from expensive NAT Gateways.
   - CloudFront / CDN caching: increase cache TTL to absorb traffic before hitting origin load balancers.

---

## 2. Package Structure & Sub-Playbooks
- `tasks/finops_audit.md`: Step-by-step checklist for generating a cloud cost audit report.
- `references/cost_optimization_playbook.md`: Detailed service-by-service teardowns (RDS, EKS, DynamoDB, BigQuery).
