---
name: datahub-export
description: Export an existing DataHub dataset through supported export tools, preserving source fields and run provenance. Use when the user requests a file from an extracted dataset.
agents: [datahub, cowork, coding]
runtime: none
---

# DataHub exports

1. Identify the saved dataset and, if relevant, the specific run. Use available catalog tools; never invent identifiers or assume internal SQLite columns.
2. Export using the supported DataHub export service/tool and its advertised formats. DataHub agents must not read SQLite directly or use general filesystem/shell tools.
3. Preserve row identity, original field names, source URLs, missing values, and run provenance where provided. Do not coerce prices or currencies without an explicit mapping.
4. Read `tasks/export_pipeline.md` for verification and `references/dataset_schema.md` for boundary guidance.
5. For an additional formatted workbook, hand the exported file to an authorized Cowork/Build workflow and load `xlsx`. This package does not include a standalone database-export script.
6. Verify the reported output path, row count, and requested scope. Never call an empty extraction a successful populated export.
