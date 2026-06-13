---
name: translation-localization
description: Translate application strings and localize i18n resources while preserving interpolation tokens, plural rules, keys, and locale conventions.
agents: [coding]
runtime: none
allowed-tools: [read_file, write_file, edit_file]
---

# Software Localization & i18n Translation Skill


## Workflow

1. Identify source/target locales and tone; read tasks/localization_workflow.md.
2. Preserve message keys, placeholders, markup, and ICU plural syntax. Translate meaning in context rather than changing program structure.
3. Check missing/extra keys, formatting, text expansion, and right-to-left layout where applicable. Label untranslated terms explicitly.

## 2. Package Structure
- `tasks/localization_workflow.md`: Primary step-by-step task playbook.
- `references/`: Supporting rubrics, schemas, and specifications.
