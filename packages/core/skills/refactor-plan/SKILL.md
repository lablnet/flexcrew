---
name: refactor-plan
description: Design phased, incremental refactoring strategies to eliminate code smells, decouple monolithic modules, and improve testability with zero regressions. Use when refactoring complex codebases, planning architectural migrations, or untangling spaghetti dependencies.
agents: [coding]
runtime: none
allowed-tools: [read_file, write_file, edit_file, text_search]
---

# Phased Refactoring Strategy Skill

Governs the systematic decomposition of legacy code and technical debt into safe, bite-sized, non-breaking pull requests.

---

## 1. The Golden Rule of Refactoring

> **Never mix refactoring with behavioral changes or feature additions in the same commit.**

A refactoring commit must preserve 100% of existing behavior and test outcomes. If a test breaks, it is either an incorrect refactoring or an over-specified test.

### The 4-Phase Refactoring Sequence:
1. **Phase 1: Characterization Tests**:
   - Write comprehensive regression tests around existing behavior before touching production code.
2. **Phase 2: Extract Interfaces & Boundaries**:
   - Introduce interfaces or adapter ports around tightly coupled classes to decouple callers.
3. **Phase 3: Incremental Internal Replacement**:
   - Refactor internal implementation details class by class, running tests after each atomic edit.
4. **Phase 4: Cleanup & Dead Code Removal**:
   - Remove deprecated legacy adapters and obsolete helper functions.

---

## 2. Package Structure
- `tasks/refactoring_phases.md`: Detailed playbook for executing multi-stage refactors.
- `references/code_smell_catalog.md`: Detection and cure guide for God classes, Feature Envy, Primitive Obsession, and Long Parameter Lists.
