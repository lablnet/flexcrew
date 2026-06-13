# Cloud Cost Optimization (FinOps) Service Playbook

Detailed architectural patterns for eliminating waste and rightsizing spend across core cloud services.

---

## 1. Compute Optimization (AWS EC2 / GCP Compute Engine)
- **Rightsizing**: Review P95 CPU and RAM metrics over a 14-day rolling window. Downsize instances where P95 CPU < 20% and memory < 30%.
- **Architecture Migration**: Transition x86 workloads to AWS Graviton (`m7g`, `c7g`, `t4g`) or GCP Tau T2A for an immediate 20-40% price-performance improvement.
- **Non-Production Scheduling**: Implement automated Lambda / Cloud Function schedules to shut down staging and development clusters outside business hours (7 PM - 7 AM weekdays and weekends).

## 2. Storage & Backup Hygiene (AWS S3 / EBS / GCP Cloud Storage)
- **gp2 to gp3 Migration**: Convert all legacy gp2 EBS volumes to gp3 for an immediate 20% baseline storage cost reduction with baseline 3000 IOPS.
- **Unattached Asset Cleanup**: Continuously identify and terminate unattached EBS volumes, orphan elastic IPs, and disused snapshots older than 90 days.
- **S3 / GCS Lifecycle Tiering**: Enforce automated lifecycle rules:
  - Day 30: Transition logs and analytics to S3 Standard-IA (Infrequent Access).
  - Day 90: Transition archives to S3 Glacier Flexible Retrieval.
  - Day 365: Expire and delete temporary build artifacts.

## 3. Network & Data Transfer Egress
- **VPC Endpoints**: Deploy Gateway VPC Endpoints for S3 and DynamoDB to route internal AWS traffic directly without incurring expensive NAT Gateway data processing fees ($0.045/GB).
- **AZ Colocation**: Ensure microservices with high inter-service chatter reside within the same Availability Zone to eliminate inter-AZ network egress fees ($0.01/GB).
- **CDN Caching**: Route public static assets through CloudFront / Cloudflare to absorb requests before reaching origin application load balancers.

## 4. Managed Databases (AWS RDS / Aurora / Cloud SQL)
- **Dev/Staging Single-AZ**: Disallow Multi-AZ replication in non-production environments; rely on automated nightly snapshots instead.
- **Storage Autoscaling**: Enable storage autoscaling with sensible ceilings rather than provisioning massive fixed disk volumes upfront.
