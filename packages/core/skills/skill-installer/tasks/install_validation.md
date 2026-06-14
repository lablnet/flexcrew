# Skill Installation & Verification Playbook

1. **Manifest Inspection**: Inspect YAML frontmatter (`name`, `description`, `runtime`, `network`).
2. **Security Audit**: Verify script dependencies and ensure no arbitrary host execution.
3. **Isolation Check**: Ensure scripts execute only within the VM sandbox.

## Third-Party Skill Installation & Security Audit Playbook

### Step 1: YAML Frontmatter Audit
- Inspect `name`, `description`, `runtime`, and `network` permissions in `SKILL.md`.
- Flag any skill requesting unexpected network access or broad tool execution.

### Step 2: Script Security Inspection
- Review bundled Python or Node scripts in `scripts/`.
- Ensure scripts run strictly inside the VM sandbox and do not attempt host filesystem escapes.

### Step 3: Installation & Verification
- Place validated skill directory into user skills root (`~/.flexcrew/skills/`).
- Verify discovery via `SkillRegistry` and confirm unit tests pass.
