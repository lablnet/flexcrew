---
name: release-notes
description: Compile customer-facing, high-impact product release notes from git commits, PR summaries, and issue trackers. Use when publishing software updates, app store release notes, changelog blogs, or stakeholder announcements.
agents: [cowork, coding]
runtime: none
allowed-tools: [read_file, write_file, edit_file, text_search]
---

# Customer-Facing Product Release Notes Skill

Transforms raw technical commits and engineering pull requests into engaging, customer-centric release notes that celebrate user benefits.

---

## 1. Release Note Taxonomy

1. **Lead Feature Highlights (The Big Rocks)**:
   - Title explaining the user superpower (e.g. *"Real-Time Collaboration: Edit Canvas Files Simultaneously"*).
   - 2-3 sentences explaining the problem solved and a screenshot/deliverable link.
2. **Improvements & Enhancements**:
   - Bulleted list of performance lifts, workflow shortcuts, and design refinements.
3. **Bug Fixes & Polish**:
   - Clean, human-readable summaries of squashed bugs (e.g. *"Fixed an issue where exporting large CSVs failed when special characters were present"*).

---

## 2. Package Structure
- `tasks/release_compilation.md`: Step-by-step authoring workflow.
- `references/user_vs_dev_notes.md`: Translation guide from engineer-speak to customer value.
