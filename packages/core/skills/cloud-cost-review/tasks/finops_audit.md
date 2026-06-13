# FinOps Cloud Cost Audit Playbook

Step-by-step operational procedure for auditing cloud bills and generating cost-reduction plans.

## Step 1: Inventory & Cost Allocation
1. Verify tag coverage: Ensure all compute, database, and storage assets possess required billing tags (`Environment`, `Service`, `Owner`, `CostCenter`).
2. Identify untagged resources (typically account for 15-25% of mystery spend).

## Step 2: Immediate Low-Hanging Fruit (Week 1 Savings)
- Terminate unattached Elastic IPs and idle load balancers ($20-30/mo per ALB with 0 traffic).
- Delete unattached EBS/Persistent Disks left behind after instance termination.
- Clean up multi-part upload aborted fragments in object storage buckets.

## Step 3: Compute & Database Rightsizing (Month 1 Savings)
- Downsize idle RDS staging/dev instances; enable auto-shutdown outside working hours (e.g., 7 PM - 7 AM weekdays and weekends).
- Review Kubernetes container resource requests vs actual usage: reduce inflated CPU requests that block pod bin-packing.

## Step 4: Strategic Commitment & Architecture (Quarter 1 Savings)
- Model Compute Savings Plans coverage.
- Migrate heavy relational workloads to read replicas or serverless autoscaling where applicable.
