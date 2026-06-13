# Dataset boundary

The DataHub application services own the SQLite schema and migrations. Skills must use the catalog/export contracts advertised by the installed tools, not hardcoded table/column assumptions.

Preserve supplied dataset ID, run ID, source URL, extraction timestamp, record identity, and field values where available. Explicitly report absent provenance; do not manufacture metadata or silently rename fields.
