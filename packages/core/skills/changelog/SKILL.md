---
name: changelog
description: Generate strict Keep a Changelog (v1.1.0) and Semantic Versioning (SemVer 2.0.0) compliant changelog entries from git commits. Use when cutting releases, updating CHANGELOG.md, or classifying changes into Added, Changed, Deprecated, Removed, Fixed, Security.
agents: [coding]
runtime: none
allowed-tools: [read_file, write_file, edit_file, text_search]
---

# Engineering Changelog & Keep a Changelog Skill

Governs the generation of standardized, auditable `CHANGELOG.md` documents following the Keep a Changelog specification.

---

## 1. Semantic Versioning Categories

Every release entry must group changes under these exact standardized headings:
- **Added**: for new features.
- **Changed**: for changes in existing functionality.
- **Deprecated**: for soon-to-be removed features.
- **Removed**: for now removed features.
- **Fixed**: for any bug fixes.
- **Security**: in case of vulnerabilities.

---

## 2. Package Structure
- `tasks/changelog_generation.md`: Git commit parsing and classification playbook.
- `references/keepachangelog_spec.md`: Format specification and link anchors.
