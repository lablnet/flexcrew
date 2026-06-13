# Author Institutional Seed/Series A Pitch Deck (10-Slide Standard)

1. Read this package's `references/blueprint.md` for the required sections/sheets and metrics, and `examples/sample_brief.md` only for an illustrative input brief.
2. Map the user's actual facts to each section. Keep unknown values as labelled placeholders; ask only for information that blocks a meaningful result. Record units, dates, currencies, and sources for numeric claims.
3. Load the `pptx` skill and read its authoring instructions. A template name describes a blueprint, not a ready-made file. Where this package bundles a generator, inspect its sample JSON and supply the user's data explicitly.
4. Author the requested file in the VM. Preserve source inputs. Validate required headings, table columns, formulas, and references against the blueprint; do not invent KPIs to fill gaps.
5. For XLSX, recalculate and audit formula caches first. Run the target format skill's scripts/render_pptx.py renderer, inspect every page PNG, and iterate on overflow, contrast, fonts, and page breaks. A text outline is not visual QA.
6. Verify the final file exists and is the requested format. Publish only the requested deliverable; keep rendered images/PDFs labelled as QA previews unless the user requests them.
