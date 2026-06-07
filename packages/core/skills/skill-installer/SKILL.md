---
name: skill-installer
description: Review and install a third-party SKILL.md package into the requested FlexCrew user or project skill directory after checking its scripts and resources.
agents: [coding]
runtime: none
allowed-tools: [read_file, write_file, edit_file]
---

# Safe Third-Party Skill Installation and Manifest Validation Skill


## Workflow

1. Read tasks/install_validation.md and references/trust_policy.md. Identify the package source and requested destination.
2. Inspect scripts, network requirements, bundled links, and name collisions before copying the complete package; never execute installation scripts implicitly.
3. Validate the installed package and refresh discovery. Skill metadata cannot grant additional role permissions.

## 2. Package Structure
- `tasks/install_validation.md`: Primary step-by-step task playbook.
- `references/`: Supporting rubrics, schemas, and specifications.
