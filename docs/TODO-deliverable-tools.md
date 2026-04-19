# TODO: Real Office Deliverable Tools (PPTX, DOCX, PDF)

> **Status:** Planned — not started  
> **Goal:** Cowork-parity deliverables: native `.pptx`, `.docx`, and polished exports (not Markdown stubs)  
> **Current:** `create_document` → Markdown, `create_presentation` → Markdown outline, `create_spreadsheet` → CSV/XLSX via exceljs

Use this doc when resuming work. Cowork tools live in `packages/core/src/tools/cowork/`.

---

## Why this exists

Today the Cowork agent can produce:

| Tool | Output today | Cowork parity target |
|------|----------------|----------------------|
| `create_document` | `.md` report | `.docx` with headings, TOC, styles |
| `create_presentation` | `.md` slide outline | `.pptx` with layouts, themes, speaker notes |
| `create_spreadsheet` | `.csv` / `.xlsx` | Rich XLSX (formats, charts, multiple sheets) |
| `export_deliverable` | Copy to `outputs/` | Same + optional PDF conversion |

Users expect **open-in-Office** files, not Markdown stand-ins.

---

## Target architecture

```mermaid
flowchart LR
    Agent["CoworkAgent"]
    Tools["Deliverable tools"]
    Libs["Generation libs"]
    Outputs["outputs/"]

    Agent --> Tools
    Tools --> Libs
    Libs --> Outputs
```

**Principles:**

- Generation runs on **host** (connected folders), not inside VM.
- Tools stay **Cowork-only** (no git, no `edit_file`).
- Prompts live in `packages/core/src/prompts/tools/cowork/` (descriptions + usage hints).
- Optional **template packs** under `<project>/.agentbuild/templates/` (user branding).

---

## Library options (evaluate in Phase D0)

### Word (`.docx`)

| Option | Pros | Cons |
|--------|------|------|
| [docx](https://www.npmjs.com/package/docx) | Pure TS, no LibreOffice | Limited vs full Word feature set |
| [officegen](https://www.npmjs.com/package/officegen) | Mature | Maintenance / API age |
| Python `python-docx` via VM | Full OOXML control | Requires VM + Python in guest |

**Recommendation:** Start with `docx` (npm) for programmatic reports; add template merge later.

### PowerPoint (`.pptx`)

| Option | Pros | Cons |
|--------|------|------|
| [pptxgenjs](https://www.npmjs.com/package/pptxgenjs) | Pure TS, charts/images | Layout fidelity vs PowerPoint |
| OOXML zip + XML | Full control | High implementation cost |
| Python `python-pptx` via VM | Mature | VM dependency |

**Recommendation:** `pptxgenjs` for v1; template-based decks in v2.

### Spreadsheet (`.xlsx` enhancements)

| Option | Notes |
|--------|-------|
| **exceljs** (already used) | Add number formats, column widths, charts, multi-sheet |
| **SheetJS** | Alternative if exceljs limits hit |

### PDF export (optional)

- `docx` / `pptx` → PDF via headless LibreOffice in VM (`sandboxed_run`) or host `soffice` if installed.
- Or `@react-pdf/renderer` for simple report PDFs only.

---

## Phased implementation plan

### Phase D0 — Design spike (3–5 days)

- [ ] Spike `docx` + `pptxgenjs` with one sample deliverable each
- [ ] Define shared schema: sections/slides map to existing tool args (backward compatible)
- [ ] Template strategy: built-in themes vs `.agentbuild/templates/`
- [ ] Bundle size impact (desktop Electron)
- [ ] VM fallback when npm libs insufficient (python-pptx path)

**Deliverable:** `docs/deliverable-tools-design.md` (split from this TODO when ready)

---

### Phase D1 — Real Word tool

- [ ] Extend `create_document` or add `create_word_document` with `format: 'md' | 'docx'`
- [ ] Headings (H1–H3), bullet lists, bold/italic, tables
- [ ] Write to `outputs/<filename>.docx`
- [ ] Update `CREATE_DOCUMENT_TOOL_DESCRIPTION` prompt with format guidance
- [ ] Unit test: generated file is valid OOXML (zip + `[Content_Types].xml`)

**Acceptance:** Cowork produces a `.docx` that opens in Word/Google Docs without errors.

---

### Phase D2 — Real PowerPoint tool

- [ ] Extend `create_presentation` or add `create_powerpoint` with `format: 'md' | 'pptx'`
- [ ] Title slide + content slides, bullets, speaker notes
- [ ] One built-in theme (16:9)
- [ ] Optional image per slide (`image_path` workspace-relative)
- [ ] Unit test: valid `.pptx` zip structure

**Acceptance:** Cowork produces a `.pptx` that opens in PowerPoint/Keynote.

---

### Phase D3 — Spreadsheet polish

- [ ] Multi-sheet XLSX
- [ ] Column widths, header bold, number/date formats
- [ ] Simple bar chart from data range (exceljs charts API)
- [ ] Keep CSV fast path for large datasets

---

### Phase D4 — Templates & branding

- [ ] Load `deck-template.pptx` / `report-template.docx` from `.agentbuild/templates/`
- [ ] Placeholder merge: `{{title}}`, `{{date}}`, section bodies
- [ ] Desktop: “Templates” picker in Cowork project settings (future)

---

### Phase D5 — PDF & export pipeline

- [ ] `export_deliverable` option: `convert_to_pdf: true`
- [ ] VM script: LibreOffice headless conversion (Cowork-only, sandboxed)
- [ ] Deliverables tray shows `.docx` / `.pptx` / `.pdf` with open-in-Finder/Explorer

---

## Tool / prompt layout (after refactor)

```
packages/core/src/prompts/tools/cowork/
  createDocument.ts      # description + docx usage hints
  createPresentation.ts  # description + pptx usage hints
  createSpreadsheet.ts
  ...
```

Role allowlist (unchanged intent):

- Cowork: `create_document`, `create_presentation`, `create_spreadsheet`, `organize_folder`, `export_deliverable`
- Coding: **disallowed** — delegate via `delegate_to_cowork`

---

## Dependencies (tentative)

```json
{
  "docx": "^9.x",
  "pptxgenjs": "^3.x",
  "exceljs": "existing"
}
```

Optional dev: `adm-zip` for OOXML validation in tests.

---

## Risks

| Risk | Mitigation |
|------|------------|
| Large npm bundles in Electron | Lazy `import()` per tool call (same pattern as exceljs today) |
| Layout fidelity | Document “good enough for business” scope; templates in D4 |
| Macro/security in Office files | No macros; static generation only |
| Cross-platform font rendering | Embed safe fonts or stick to Calibri/Arial equivalents |

---

## Related docs

- [Desktop Modes](desktop_modes.md) — Cowork tab, deliverables tray
- [Multi-Agent Architecture](multi_agent.md) — Cowork specialist role
- [TODO: Hypervisor VM](TODO-hypervisor-vm.md) — VM path for LibreOffice PDF conversion

---

## Resume checklist

When picking this up:

1. Read `packages/core/src/tools/cowork/createDocument.ts` and `createPresentation.ts`
2. Read prompt vars in `packages/core/src/prompts/tools/cowork/`
3. Run Phase D0 spike in a branch; attach sample `.docx` / `.pptx` to PR
4. Add tests under `packages/core/tests/unit/tools/cowork/`
5. Update `docs/tool_execution.md` deliverables section