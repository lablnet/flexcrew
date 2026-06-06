# Skill Trust Policy Reference

- Built-in skills (`packages/core/skills/`) are trusted.
- User and third-party skills require explicit user approval before network access is granted.
- Skills must never attempt to access host directories outside the workspace boundary.

## Skill Trust & Security Policy
- Built-in skills (`packages/core/skills/`) are trusted.
- User skills require explicit user approval for network operations.
- All scripts execute inside the VM sandbox with host fallback strictly blocked.

### Security Boundary Rules
- Built-in skills (`packages/core/skills/`) are pre-approved and trusted.
- Third-party skills requesting network access require explicit user authorization.
- Scripts execute exclusively in isolated VM containers; host execution is strictly forbidden.
