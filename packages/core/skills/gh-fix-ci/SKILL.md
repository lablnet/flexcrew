---
name: gh-fix-ci
description: Diagnose and resolve failing GitHub Actions and CI/CD pipelines. Use when parsing build logs, reproducing test failures locally, fixing flaky tests, or resolving broken dependency graphs.
agents: [coding]
runtime: none
allowed-tools: [read_file, write_file, edit_file, text_search]
---

# CI/CD Failure Diagnosis & Remediation Skill

Provides a disciplined approach to analyzing continuous integration failures, separating flaky environmental issues from genuine regressions, and shipping deterministic fixes.

---

## 1. Investigation Workflow

1. **Log Parsing & Error Extraction**:
   - Scan raw CI logs for exact failure signatures (compilation error, assertion failure, timeout, OOM).
2. **Local Reproduction**:
   - Reproduce failure locally in an identical isolated environment.
3. **Root Cause Analysis**:
   - Differentiate concurrency races, unhandled promise rejections, and missing environment secrets.
4. **Fix & Verification**:
   - Apply deterministic patch and re-run CI suite.

---

## 2. Package Structure
- `tasks/ci_root_cause.md`: Playbook for diagnosing CI pipelines.
- `references/failure_signatures.md`: Catalog of common GitHub Actions error patterns.
