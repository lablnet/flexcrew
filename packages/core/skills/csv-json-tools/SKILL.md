---
name: csv-json-tools
description: Validate, clean, convert, query, and transform CSV, NDJSON, and JSON files using DuckDB and Python. Use when converting formats, running SQL queries directly on CSV/Parquet files, verifying RFC 4180 escaping, or flattening nested JSON payloads.
agents: [cowork, coding, datahub]
runtime: python
allowed-tools: [read_file, write_file, edit_file, run_skill_script]
---

# CSV & JSON Tools Skill (Conversion • Validation • DuckDB)

This skill provides fast, robust tabular format transformations and in-process SQL querying across CSV, JSON, NDJSON, and Parquet data.

---

## 1. Core Operating Workflows

1. **Format Conversion**:
   - Convert between CSV, JSON array, and line-delimited NDJSON with proper type inference and UTF-8-sig encoding.
2. **In-Process SQL Queries via DuckDB**:
   - Execute zero-copy SQL directly against CSV or Parquet files without spinning up an external database:
     ```python
     import duckdb
     results = duckdb.query("SELECT category, SUM(amount) FROM 'sales.csv' GROUP BY category").df()
     ```
3. **RFC 4180 Compliance**:
   - Proper escaping of commas, newlines, and double quotes (`""`).

---

## 2. Package Structure
- `tasks/format_conversion.md`: Step-by-step data transformation patterns.
- `scripts/convert_validate.py`: CLI tool for lossless format conversions.
