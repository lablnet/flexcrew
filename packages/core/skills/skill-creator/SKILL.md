---
name: skill-creator
description: Create, structure and validate a new FlexCrew skill (SKILL.md plus optional scripts, references and assets). Use when the user asks to make, package or improve a skill.
agents: [coding, cowork]
---

# Skill creator

A skill is a folder that teaches an agent one repeatable task. Keep the context window lean: the agent sees only the `name` and `description` until the skill is activated.

## Layout

```
my-skill/
├── SKILL.md        required: frontmatter + instructions (aim for < 500 lines)
├── references/     optional: deep-dive docs, read only when needed
├── scripts/        optional: Python/Node helpers, executed in the VM (never read into context)
└── assets/         optional: templates and static files
```

## Frontmatter

```yaml
---
name: kebab-case-name          # matches the folder name
description: What it does AND when to use it (trigger words the user would say).
agents: [coding, cowork]       # optional; omit for every agent
runtime: python                # optional: python | node | none
requires: [python-docx]        # optional: packages the VM must provide
network: false                 # true only if scripts need internet (user must approve)
---
```

The description is the only thing used to decide whether to load the skill, so state both the capability and the trigger.

## Workflow

1. Collect 2–3 concrete example requests the skill must handle.
2. Decide what belongs in `SKILL.md` (the workflow) versus `references/` (details) versus `scripts/` (deterministic work).
3. Write `SKILL.md` in the imperative. Explain *why* for non-obvious rules; do not restate what a capable model already knows.
4. Put project skills in `<project>/.flexcrew/skills/<name>/`, personal ones in `~/.flexcrew/skills/<name>/`.
5. Test by asking for each example request and checking the agent loads and follows the skill.

## Checklist

- Description names the trigger conditions.
- `SKILL.md` links every file in `references/` and `scripts/` it expects to be used.
- Scripts take arguments and print results; they do not prompt for input.
- No secrets, absolute host paths or network calls unless declared.

