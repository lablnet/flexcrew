# Tabular Data Cleaning Pipeline Playbook

Step-by-step pipeline for ingesting, profiling, and sanitizing tabular datasets.

---

## Step 1: Structural Audit & Deduplication
1. Check for identical duplicate rows: `df.drop_duplicates()`.
2. Check for duplicate entity keys with conflicting data (e.g. same user email with two different account IDs).

## Step 2: Column Normalization & Casing
- Standardize all column headers to `snake_case`: lowercase alphanumeric characters with single underscores.
- Strip leading and trailing whitespace from string columns: `df[col] = df[col].astype(str).str.strip()`.

## Step 3: Missing Value Treatment
- Calculate missingness percentage per column: `df.isnull().mean() * 100`.
- Drop columns with > 70% missingness unless documented as intentionally sparse.
- Impute numeric columns with median (resilient to outliers) and categorical with `"Unknown"`.
