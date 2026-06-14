---
name: dependency-upgrade
description: Audit, evaluate, and systematically upgrade npm, pnpm, and Python dependencies. Use when upgrading packages, analyzing breaking changes in release notes, resolving peer dependency conflicts, or auditing security advisories.
agents: [coding]
runtime: none
allowed-tools: [read_file, write_file, edit_file, text_search]
---

# Systematic Dependency Upgrade & SemVer Evaluation Skill

Governs the safe, incremental upgrading of third-party libraries while preventing regressions and breaking changes.

---

## 1. Upgrade Tiers

1. **Patch Upgrades (x.y.Z)**:
   - Bug fixes and minor security patches. Low risk. Auto-test and merge after CI passes.
2. **Minor Upgrades (x.Y.z)**:
   - Backward-compatible feature additions. Verify deprecation notices in release notes.
3. **Major Upgrades (X.y.z)**:
   - Breaking API changes. Read official migration guides; update deprecated method calls before upgrading package.json.

---

## 2. Package Structure
- `tasks/upgrade_cycle.md`: Step-by-step upgrade workflow.
- `references/semver_risk_evaluation.md`: SemVer risk evaluation matrix.
