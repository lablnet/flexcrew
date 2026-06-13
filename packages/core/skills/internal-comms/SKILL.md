---
name: internal-comms
description: Draft executive company all-hands updates, weekly departmental syncs, engineering postmortems, change management notices, and internal FAQs.
agents: [cowork, chat]
---

# Internal Communications Skill

Draft high-trust internal announcements, organizational updates, and engineering postmortems.

## Standard Formats

### 1. Weekly Departmental 3P Update (Progress, Plans, Problems)
```markdown
# Engineering Weekly Sync: Week 46, 2026

## 1. Progress (What We Shipped This Week)
- Shipped multi-agent progressive disclosure skill loader to staging.
- Reduced p99 API latency by 42% through connection pooling.

## 2. Plans (Top Priorities for Next Week)
- Deploy LibreOffice headless sandbox container for DOCX/PDF rendering.
- Complete load testing on event ingestion pipeline.

## 3. Problems (Blockers & Critical Risks)
- Blocker: Awaiting third-party security audit sign-off for enterprise pilot.
- Help Needed: Design review for split-pane chat preview layout.
```

### 2. Blameless Engineering Postmortem (RCA)
- **Incident Summary**: Duration, business impact, severity classification.
- **Timeline**: Chronological sequence of triggers, alerts, containment, and recovery.
- **Root Cause (5 Whys)**: Deep systemic flaw identification.
- **Action Items**: Preventative engineering tasks with owners and ticket links.
