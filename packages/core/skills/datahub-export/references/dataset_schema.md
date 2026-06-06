# DataHub SQLite Database Schema Reference

## Table: templates
- `id` (TEXT PRIMARY KEY): Unique template slug (e.g. `amazon-deals`).
- `name` (TEXT NOT NULL): Human-readable name.
- `url_pattern` (TEXT NOT NULL): Target URL matching pattern.
- `stepwright_spec` (TEXT NOT NULL): JSON serialized StepWright automation definition.
- `created_at` (INTEGER NOT NULL): Epoch timestamp.

## Table: runs
- `id` (TEXT PRIMARY KEY): UUID of the execution run.
- `template_id` (TEXT NOT NULL REFERENCES templates(id)): Associated template.
- `status` (TEXT NOT NULL): `pending`, `running`, `completed`, `failed`.
- `records_count` (INTEGER NOT NULL DEFAULT 0): Total extracted items.
- `started_at` (INTEGER NOT NULL): Start epoch timestamp.
- `completed_at` (INTEGER): Completion epoch timestamp.

## Table: records
- `id` (TEXT PRIMARY KEY): Record UUID.
- `run_id` (TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE): Parent run UUID.
- `source_url` (TEXT NOT NULL): Specific webpage URL scraped.
- `data_json` (TEXT NOT NULL): JSON payload of extracted entity attributes.
- `created_at` (INTEGER NOT NULL): Extraction timestamp.
