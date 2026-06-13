# Skill Creator Playbook: Authoring Production-Grade Agent Skills

Instructions for designing and testing self-contained skills adhering to open agent standard (`SKILL.md`).

## Anatomy of a Skill
```
skill-name/
├── SKILL.md                 # YAML frontmatter + core prompt & operational rules
├── tasks/                   # Deep markdown playbooks for individual workflows
├── references/              # Schemas, rubrics, templates, and specs
├── troubleshooting/         # Known failure modes, workarounds, and edge cases
└── scripts/                 # Isolated Python / Node execution scripts (VM-only)
```

## Step-by-Step Creation
1. Define clear YAML frontmatter: `name`, `description`, `agents`, `runtime`, `requires`, `allowed-tools`.
2. Ensure description is concise and keyword-dense for progressive discovery.
3. Keep `SKILL.md` body under 500 lines: delegate deep execution playbooks into `tasks/`.
4. Implement automated validation with `scripts/validate_skill.py`.
