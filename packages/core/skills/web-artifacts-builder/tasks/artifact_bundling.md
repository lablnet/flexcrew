# Web Artifact Bundling Playbook

1. **Single-File Bundling**: Bundle React, Tailwind, and interactive widgets into a self-contained HTML file.
2. **In-Memory Dependencies**: Use CDN imports or inline data URIs for all icons and styles.
3. **Sandbox Configuration**: Preview artifacts inside an isolated iframe sandbox without network access.

## Self-Contained Web Artifact Bundling Playbook

### Step 1: Single-File Architecture
- Bundle HTML, CSS, and JavaScript into a single self-contained `.html` file.
- Inline styles using Tailwind CDN or inline `<style>` tags.

### Step 2: Interactive Component Scaffolding
- Mount React or Vue components into a root `#root` container using Babel standalone or pre-bundled JS.
- Ensure components handle window resizing and dark mode toggles gracefully.

### Step 3: Sandbox Verification
- Test loading inside an iframe with `sandbox="allow-scripts"` to verify zero external dependencies.
