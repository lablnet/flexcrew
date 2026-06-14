# PDF Task Playbook: Interactive Form Filling & Field Audit

Guides inspecting and populating AcroForm and XFA fields in standard PDF documents.

## Procedure
1. Enumerate field keys using `pypdf.PdfReader.get_fields()`.
2. Inspect field types: text boxes, checkboxes, radio groups, dropdown selections.
3. Fill values via `pypdf.PdfWriter.update_page_form_field_values()`.
4. Flatten form annotations to lock filled values into printable vectors.

## AcroForm Programmatic Filling Workflow
1. Enumerate field names and types using `pypdf.PdfReader.get_fields()`.
2. Populate fields via `pypdf.PdfWriter.update_page_form_field_values()`.
3. Flatten annotations to lock field values into static vector output.
