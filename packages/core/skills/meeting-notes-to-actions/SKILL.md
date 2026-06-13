---
name: meeting-notes-to-actions
description: Transform raw, unstructured meeting notes into clear decisions, discussion summaries, and actionable tasks with assignees and deadlines (RACI framework).
agents: [cowork, chat]
---

# Meeting Notes to Action Items Skill

Convert messy, rambling, or raw conversational notes into crisp, accountable executive summaries.

## Standard Output Structure

```markdown
# Meeting Summary: [Topic / Project Name]

**Date & Time:** [YYYY-MM-DD • 10:00 - 10:45 AM UTC]  
**Meeting Lead:** [Name]  
**Attendees:** [Name 1, Name 2, Name 3]  

---

## 1. Executive Summary & Core Decisions Made
- **Decision 1**: Decision text and rationale.
- **Decision 2**: Decision text and rationale.

---

## 2. Key Discussion Topics & Context
- **Topic A**: Key debate points, data referenced, and consensus reached.
- **Topic B**: Unresolved questions deferred to future syncs.

---

## 3. Action Items Matrix (RACI Framework)

| Task Description | Responsible (Owner) | Accountable | Deadline | Status |
| :--- | :--- | :--- | :--- | :--- |
| Finalize API schema specs | @umer | VP Eng | Nov 18, 5pm | Not Started |
| Send revised contract redline | @legal | GC | Nov 20, 12pm | In Progress |
| Schedule load testing window | @devops | Tech Lead | Nov 22, EOD | Pending |

---

## 4. Next Sync
- **Date**: [Next Meeting Date & Time]
- **Agenda Items**: Reviewing action item delivery and benchmark test results.
```
