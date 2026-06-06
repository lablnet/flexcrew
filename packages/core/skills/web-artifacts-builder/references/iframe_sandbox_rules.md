# Web Artifact Iframe Sandbox Security

- Sandbox attributes: `sandbox="allow-scripts"` (strictly omit `allow-same-origin` to prevent credential access).
- Network access: Disallowed by default inside artifact preview frames.

## Iframe Sandbox Security Standards
- Use `sandbox="allow-scripts"` to prevent parent window access.
- Strictly omit `allow-same-origin` to isolate cookies and local storage.

### Sandbox Flags
- `sandbox="allow-scripts"`: Permits JavaScript execution.
- Strictly omit `allow-same-origin` to isolate cookies and local storage.
- Never grant `allow-top-navigation` or `allow-popups` without explicit user consent.
