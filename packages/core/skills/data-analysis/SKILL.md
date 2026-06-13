---
name: data-analysis
description: Ingest, profile, statistically analyze, and visualize tabular datasets using Pandas, NumPy, and Matplotlib inside the VM. Use when asked to perform exploratory data analysis (EDA), generate charts, compute correlations, or identify trends.
agents: [cowork, coding, finance]
runtime: python
requires: [pandas, matplotlib, numpy]
allowed-tools: [read_file, write_file, edit_file, run_skill_script]
---

# Tabular Data Analysis & Visualization Skill

Provides an institutional workflow for ingesting structured data, computing robust descriptive statistics, and generating publication-ready charts.

---

## 1. Analysis Workflow

1. **Data Ingestion & Sanity Auditing**:
   - Inspect shape, schema types, missing percentages, and duplicated rows.
   - Report statistical summary: count, mean, median, standard deviation, interquartile range (IQR), skewness.
2. **Chart Generation & Deliverable Discipline**:
   - Always generate high-resolution (150-300 DPI) charts saved to `$FLEXCREW_OUTPUT_DIR`.
   - Adhere to accessible palettes (avoid rainbow charts; use clean single-hue blues `#4F46E5` or categorical ColorBrewer sets).
   - Label all axes with units and include descriptive titles.

---

## 2. Package Structure
- `tasks/exploratory_data_analysis.md`: Detailed EDA playbook.
- `scripts/analyze_dataset.py`: Automated profiling script outputting JSON summaries and distribution plots.

## Scope and routing

Use this skill for descriptive profiling, summaries, correlations, and charts. Use `data-cleaning` for a dedicated cleaning deliverable. Use `data-science` for statistical inference, experiments, predictive models, or forecasting. Do not fit a model for a descriptive question.
