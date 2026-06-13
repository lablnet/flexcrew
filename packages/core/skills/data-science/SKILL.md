---
name: data-science
description: >
  Plan, analyze, visualize, and model structured data with reproducible Python
  workflows. Use for data cleaning, exploratory data analysis, statistical
  inference, predictive modeling, model evaluation, experiments, forecasting,
  and communicating findings. Prefer transparent assumptions, validated inputs,
  leakage-safe evaluation, and actionable outputs.
agents: [cowork, coding, finance]
---

# Data science workflow

Use for experiments, statistical inference, modeling, segmentation, and forecasting. For descriptive summaries and routine charts load `data-analysis`; for a cleaned-data deliverable load `data-cleaning`.

1. Identify the decision, row granularity, outcome, provenance, and success metric. Inspect the actual inputs before assuming their schema.
2. Reconcile row counts, keys, missingness, units/currencies, joins, and time coverage. Preserve raw data and document transformations.
3. Read the relevant sections of `references/workflows.md` before inference, modeling, forecasting, or detailed implementation. It contains Python examples, leakage-safe validation, experiment checks, and reporting standards.
4. Start with a descriptive or simple baseline. Split temporal/entity data appropriately; fit preprocessing only on training folds. Report uncertainty and compare against the baseline.
5. Record inputs, dependency versions, seeds, split strategy, and reproduction commands. Verify numeric claims against calculated outputs and inspect charts.
6. Deliver only useful final files, with source references, assumptions, limitations, and reproducible code. Never fabricate observations, citations, or model quality.

## Execution boundary

Use only the active role's tools. Run scripts through the VM bridge in Cowork/Build. Check required packages before work; do not install or execute on the host as a fallback. Finance remains limited to its saved workspace and dedicated analysis tools; it cannot run this Python workflow. Request a supported specialist for that work.
