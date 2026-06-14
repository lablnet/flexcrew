# Executive Communications & C-Suite Messaging Playbook

This playbook outlines frameworks for drafting communications for CEOs, Board Members, VPs, and institutional investors.

---

## 1. Principles of Executive Brevity

Executives make dozens of high-consequence decisions per day. They scan messages looking for three specific signals:
1. **What decision is required from me?**
2. **What is the risk or downside?**
3. **What is the deadline for this action?**

If these three elements are buried under narrative paragraphs, the message fails.

---

## 2. The 3-Bullet Decision Memo Pattern

```markdown
Subject: [Decision by Thursday 5pm] Vendor Selection for Enterprise Log Aggregation

Hi [Executive Name],

We need your sign-off to execute a 1-year contract with Datadog ($85k ARR) for our cloud infrastructure logging before our legacy Splunk contract expires on Dec 1.

Key Considerations:
- **Financial Impact**: Datadog saves $34k/year compared to renewing Splunk ($119k quote) and is budgeted under Q4 DevOps spend.
- **Security & Compliance**: Datadog meets our SOC2 Type II and HIPAA requirements; security review passed with zero blockers on Monday.
- **Implementation Risk**: Migration takes 2 weeks; our staging cluster has already tested ingestion with zero dropped events.

Next Step:
Please reply with "Approved" or let me know if you would like to review the full security scorecard before Thursday at 5 PM.

Best,
[Your Name]
```

---

## 3. The 3P Weekly Status Update Pattern

When providing regular operational updates to leadership, use the **Progress, Plans, Problems (3P)** framework:

```markdown
Subject: [Weekly Update] Payments Team — Week of Nov 11 (Green)

Hi Team,

Executive Summary:
Payment processing reliability was 99.98% this week. Stripe webhook migration completed 2 days ahead of schedule.

1. Progress (Delivered this week):
   - Migrated 100% of US checkout traffic to new webhook listeners.
   - Reduced checkout page bounce rate by 2.1% through auto-retry logic.

2. Plans (Priorities for next week):
   - Roll out 3D Secure 2.0 fallback rails for European credit cards.
   - Finalize audit logging for PCI DSS Q4 compliance scan.

3. Problems (Risks & blockers):
   - **Yellow Risk**: Third-party SMS OTP delivery provider experienced intermittent 30s delays in Germany. We are standing up a secondary Twilio route by Wednesday.

Best,
[Your Name]
```
