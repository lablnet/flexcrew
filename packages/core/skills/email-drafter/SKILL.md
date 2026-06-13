---
name: email-drafter
description: Draft high-impact executive, client, and team emails across diverse tones (BLUF, escalations, updates, negotiations). Use when asked to write, polish, or reply to professional emails.
agents: [cowork, chat]
---

# Email Drafter Skill

Author high-clarity professional emails that respect the reader's time and drive action.

## Core Framework: BLUF (Bottom Line Up Front)

Every high-stakes email must lead with the conclusion or ask within the first two sentences. Executives and busy partners read the first 5 lines on mobile before deciding whether to act or triage.

```
[Subject Line: Prefix + Concrete Topic + Action/Date]
[Greeting]
[The Lead: Bottom Line Up Front — The Ask or Core Announcement]
[Context / Key Facts: 2-4 concise bullets, not paragraphs]
[Next Steps & Explicit Deadlines: Who owns what by when]
[Closing / Sign-off]
```

## Subject Line Taxonomy

Never use vague subjects like *"Quick question"* or *"Update"*. Use structured prefixes:
- `[Action Required] Sign off on Q3 Cloud Migration by Fri 5pm`
- `[Decision] Choice between Vendor A and B for CRM`
- `[Update] Project Titan: Alpha Milestone Complete (Green)`
- `[Urgent] Payment Gateway Latency Incident - Resolution in Progress`
- `[FYI] New Employee Onboarding Guide v2.4 (No action needed)`

## Tonal Modes & Blueprints

### 1. Executive / C-Suite Briefing
- **Tone**: Decisive, concise, numbers-driven. Zero conversational filler ("hope you're well").
- **Structure**:
  ```markdown
  Subject: [Decision Needed] Approving $45k Budget Allocation for Security Audit

  Hi [Name],

  We need approval for a $45k third-party penetration testing engagement with [Firm] starting Nov 18. This is required to satisfy enterprise customer compliance before our Q1 rollout.

  Key Facts:
  - Scope: Core API, Auth microservice, and customer data pipeline.
  - Alternatives: Vendor B quoted $62k; Vendor C lacked SOC2 certification.
  - Budget impact: Covered within existing unallocated Q4 Ops budget.

  Next Step:
  Please reply "Approved" by Thursday at 3 PM to proceed with signing.
  ```

### 2. High-Severity Escalation / Bad News
- **Rules**: Never hide the bad news at the bottom. Acknowledge impact immediately, outline the containment plan, and state when the next update will occur.
- **Structure**:
  ```markdown
  Subject: [Incident Update #1] Payment Processing Degradation (15% Error Rate)

  Team,

  We are experiencing elevated error rates on checkout payments affecting ~15% of European transactions since 07:15 UTC.

  Current Status:
  - Impact: Stripe EU webhook timeouts leading to failed orders.
  - Containment: Traffic is being rerouted to fallback payment rails.
  - Customer comms: Status page updated; support has incident macros.

  Next Update: 08:30 UTC or upon resolution. Lead on-call: @umer.
  ```

### 3. Client Negotiation / Sensitive Request
- **Tone**: Warm, collaborative, firm on core boundaries.
- **Rules**: Frame constraints around shared goals and timelines rather than blame.

## Pre-Send Quality Gate
Before outputting any drafted email, verify:
- [ ] Is the primary call to action (CTA) unambiguous?
- [ ] Is there an explicit date/time for requested responses?
- [ ] Could any paragraph be replaced with bullet points?
- [ ] Are filler phrases removed? (*"Just wanted to follow up"*, *"I was wondering if"*).
