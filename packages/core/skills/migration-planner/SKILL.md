---
name: migration-planner
description: Plan and execute zero-downtime database migrations, microservice decouplings, and cloud infrastructure transitions using expand-and-contract patterns. Use when altering active production schemas, migrating large tables without table locks, or planning data cutovers.
agents: [coding]
runtime: none
allowed-tools: [read_file, write_file, edit_file, text_search]
---

# Zero-Downtime Migration & Data Cutover Skill

Provides safe operational playbooks for modifying high-traffic production databases and migrating services with zero downtime.

---

## 1. Expand and Contract Protocol

Never execute destructive schema changes in a single release. Always sequence migrations across 4 distinct deployment phases:

1. **Phase 1: Expand (Additive Migration)**:
   - Add new columns or tables as nullable or with safe defaults.
   - Deploy code that dual-writes to both legacy and new structures.
2. **Phase 2: Backfill**:
   - Run asynchronous background workers in bounded batches (e.g. 500 rows/sec) to backfill historical rows without locking the table.
3. **Phase 3: Read Cutover**:
   - Verify 100% data parity between old and new structures.
   - Deploy code to switch read queries to the new structure.
4. **Phase 4: Contract (Destructive Cleanup)**:
   - Deprecate write path to legacy columns.
   - Drop old column/table in a subsequent maintenance cycle.

---

## 2. Package Structure
- `tasks/phase_sequencing.md`: Step-by-step zero-downtime execution guide.
- `references/dual_write_playbook.md`: Dual-writing and data reconciliation checklist.
