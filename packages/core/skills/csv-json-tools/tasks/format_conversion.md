# Tabular Data Format Conversion & Transformation Playbook

Standard operational guidelines for converting between CSV, JSON, NDJSON, and Parquet formats.

---

## 1. Conversion Matrix & Formats
- **CSV to JSON**: Parse CSV with explicit delimiter detection (handle commas, semicolons, and tabs). Cast date strings to ISO-8601 and numbers to floats/integers.
- **JSON to CSV**: Flatten nested JSON structures into dotted column keys (`user.profile.name` -> `user_profile_name`).
- **CSV/JSON to Parquet**: Use DuckDB or PyArrow to write columnar Parquet files with dictionary encoding and Snappy compression for 5x-10x storage savings and sub-second analytical queries.

---

## 2. Integrity Checklist
- [ ] Encode CSVs with `utf-8-sig` (UTF-8 with BOM) for seamless opening in Microsoft Excel without character corruption.
- [ ] Enforce RFC 4180 escaping: fields containing commas, quotes, or newlines must be enclosed in double quotes, with internal quotes escaped as `""`.
- [ ] Verify that numeric columns with leading zeros (e.g. US ZIP codes, postal codes) are preserved as strings rather than stripped into integers.
- [ ] Validate that dates adhere strictly to ISO-8601 format (`YYYY-MM-DD` or `YYYY-MM-DDTHH:MM:SSZ`).
