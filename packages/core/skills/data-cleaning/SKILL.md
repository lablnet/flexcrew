---
name: data-cleaning
description: Ingest, profile, deduplicate, normalize, and sanitize dirty datasets (CSV, JSON, SQL tables, Excel). Use when cleaning messy tabular data, handling missing values, standardizing dates and phone numbers, resolving casing inconsistencies, or trimming whitespace.
agents: [cowork, coding, datahub]
runtime: python
requires: [pandas]
allowed-tools: [read_file, write_file, edit_file, run_skill_script]
---

# Tabular Data Cleaning & Sanitization Skill

Governs the systematic cleaning, deduplication, imputation, and normalization of real-world datasets using deterministic Python/Pandas workflows.

---

## 1. Data Cleaning Taxonomy

1. **Whitespace & String Sanitization**:
   - Strip leading/trailing whitespace (`.str.strip()`), collapse internal whitespace, and normalize Unicode encoding (`NFKC`).
2. **Missing Value Imputation**:
   - Categorical missing: Impute with `"Unknown"` or explicit sentinel category.
   - Numeric missing: Impute with median (for skewed distributions) or mean (for normal distributions). Never drop rows silently without reporting null percentages.
3. **Date & Timestamp Standardization**:
   - Standardize all dates to ISO-8601 strings (`YYYY-MM-DD` or `YYYY-MM-DDTHH:MM:SSZ`).
4. **Deduplication**:
   - Exact deduplication vs Fuzzy deduplication (Jaro-Winkler / Levenshtein distance on entity names and addresses).

---

## 2. Package Structure
- `tasks/cleaning_pipeline.md`: Step-by-step pipeline from raw ingestion to clean export.
- `references/anomaly_detection.md`: Outlier detection using IQR (Interquartile Range) and Z-score methods.
