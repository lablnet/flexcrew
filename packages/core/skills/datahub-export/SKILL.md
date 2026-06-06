---
name: datahub-export
description: Export extracted web scraping datasets, recurring monitor runs, and tabular records from DataHub into structured CSV, JSON, Parquet, or Excel workbooks with full provenance metadata. Use when an agent or user requests exporting scraped data, formatting web crawl records, or syncing DataHub SQLite tables to external files.
agents: [datahub, cowork, coding]
runtime: python
requires: [openpyxl]
allowed-tools: [read_file, write_file, edit_file, run_skill_script]
---

# DataHub Export & Dataset Serialization Skill

This skill governs exporting extracted web scraping datasets, scheduled monitor runs, and tabular record snapshots from the DataHub SQLite persistence store (`$FLEXCREW_HOME/datahub/datahub.sqlite`) into clean, consumer-ready file deliverables (CSV, JSON, XLSX, NDJSON).

---

## 1. Provenance & Integrity Standards

Every exported dataset must maintain data lineage and auditability:

1. **Mandatory Metadata Headers**:
   - `_extracted_at`: ISO-8601 UTC timestamp of crawl execution.
   - `_source_url`: Full canonical target URL from which the record was scraped.
   - `_template_id`: Foreign key identifier of the StepWright extraction template.
   - `_run_id`: Execution run UUID.
2. **Schema Invariants**:
   - Field names must be snake_case, alphanumeric strings without whitespace (`price_usd`, `product_title`).
   - Null values must be represented consistently (empty string `""` in CSV, `null` in JSON; never `"NaN"` or `"null"` as string literals).
   - Numeric fields (prices, counts, ratings) must be parsed into clean floats or integers; currency symbols (`$`, `€`, `£`) should be separated into a distinct currency code column or stripped to numeric minor units.

---

## 2. Export Formats & Use Cases

| Format | Extension | Primary Audience | Invariants |
|---|---|---|---|
| **CSV** | `.csv` | General analysis, Excel import, Google Sheets | UTF-8 with BOM (`utf-8-sig`) for Excel compatibility; RFC-4180 escaping. |
| **JSON** | `.json` | API payloads, web frontends, document databases | UTF-8 formatted array of typed objects. |
| **NDJSON** | `.jsonl` | BigQuery, DuckDB, streaming pipelines | One JSON object per line, unformatted, trailing newline. |
| **Excel** | `.xlsx` | Business stakeholders, financial reviews | Formatted header row (indigo fill `#4F46E5`, white text), auto-fitted column widths, frozen top row. |

---

## 3. Package Structure & Sub-Playbooks

- **Tasks**:
  - `tasks/export_pipeline.md`: Detailed procedure for extracting, cleaning, and formatting datasets from SQLite.
- **References**:
  - `references/dataset_schema.md`: Complete DataHub SQLite table definitions (`templates`, `runs`, `records`) and mapping rules.
- **Scripts**:
  - `scripts/export_dataset.py`: CLI tool to query DataHub SQLite database and export runs into CSV, JSON, or Excel.

---

## 4. Quick Execution (via run_skill_script)

```bash
# Export the latest run for template 'amazon-deals' to formatted Excel
python packages/core/skills/datahub-export/scripts/export_dataset.py --template amazon-deals --format xlsx --out deals.xlsx

# Export run UUID to clean JSON with provenance metadata
python packages/core/skills/datahub-export/scripts/export_dataset.py --run-id 8a3b-4c2d --format json --out dump.json
```
