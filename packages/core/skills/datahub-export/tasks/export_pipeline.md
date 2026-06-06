# DataHub Dataset Export Playbook

Standard procedure for exporting scraped web datasets and recurring monitor records from the DataHub SQLite database (`$FLEXCREW_HOME/datahub/datahub.sqlite`).

---

## 1. Export Sequence
1. **Query Database**: Connect to `datahub.sqlite` using read-only connection. Query `records` joined with `runs` and `templates` by target `template_id` or `run_id`.
2. **Metadata Enrichment**: Ensure each row carries `_source_url`, `_extracted_at`, and `_run_id` for provenance tracking.
3. **Format Serialization**:
   - CSV: Export with `utf-8-sig` encoding and RFC-4180 quote escaping.
   - Excel (XLSX): Apply indigo header styling (`#4F46E5`), auto-fit column widths, and freeze top header row.
   - JSON / NDJSON: Format as array of objects with strict null representation.
