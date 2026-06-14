---
name: log-analyzer
description: Parse, correlate, filter, and extract root-cause incident signatures from distributed server logs, stack traces, and access logs (JSON, Logfmt, Apache, Syslog). Use when debugging production outages, identifying error spikes, or correlating trace IDs.
agents: [coding]
runtime: python
allowed-tools: [read_file, write_file, edit_file, run_skill_script]
---

# Log Analysis & Incident Root-Cause Correlation Skill

Governs the systematic ingestion, parsing, error-clustering, and root-cause isolation of high-volume server logs.

---

## 1. Investigation Methodology

1. **Incident Boundary Isolation**:
   - Define the incident time window ($T_{	ext{start}}$ to $T_{	ext{end}}$).
   - Filter logs by HTTP 5xx status codes, level `ERROR`/`FATAL`, or unhandled exception signatures.
2. **Signature Clustering & Fingerprinting**:
   - Group raw stack traces by exception class and top frame (e.g. `ConnectionTimeoutError: database at 10.0.4.12:5432`).
   - Measure error frequency and blast radius (how many unique customer IDs or IP addresses were affected).
3. **Trace ID Correlation**:
   - Trace an anomalous request end-to-end across API Gateway -> Auth Service -> Database -> Cache.

---

## 2. Package Structure
- `tasks/log_correlation.md`: Step-by-step incident log correlation playbook.
- `references/error_fingerprints.md`: Catalog of common server and database failure signatures.
