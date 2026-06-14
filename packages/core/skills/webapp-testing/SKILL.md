---
name: webapp-testing
description: End-to-end web application testing, automated browser verification, Playwright test generation, accessibility checks, and network/console error auditing in the VM sandbox. Use when testing web UIs, validating authentication flows, capturing full-page screenshots, or verifying responsive layouts.
agents: [coding]
runtime: python
requires: [playwright]
network: true
allowed-tools: [read_file, write_file, edit_file, run_skill_script]
---

# Web Application End-to-End Testing Skill (Playwright)

This skill provides an autonomous testing workflow for inspecting, interacting with, and verifying web applications in an isolated headless browser environment.

---

## 1. The Recon-Then-Act Workflow

Autonomous browser testing must follow a strict 3-phase cycle to avoid brittle executions:

```mermaid
flowchart LR
    Recon[1. Reconnaissance<br/>Inspect DOM, roles, labels] --> Act[2. Action Execution<br/>Click, fill, select]
    Act --> Assert[3. Assertion & Evidence<br/>Assert state, capture PNG]
```

1. **Phase 1: Reconnaissance**:
   - Navigate to target URL (`page.goto(url)`).
   - Wait for a relevant visible application-ready element using a web-first assertion.
   - Query interactive accessibility tree: discover elements via `page.get_by_role()`, `page.get_by_label()`, and `page.get_by_text()`. Never rely on fragile generated CSS classes (e.g. `.css-19v8x0`).
2. **Phase 2: Action Execution**:
   - Perform user interactions with auto-waiting.
   - Inject input through semantic controls: `page.get_by_label("Password").fill(secret)`.
   - Submit forms with explicit expectations: `page.get_by_role("button", name="Log in").click()`.
3. **Phase 3: Assertion & Visual Verification**:
   - Assert visual state transitions (e.g. `expect(page.get_by_role("heading", name="Dashboard")).to_be_visible()`).
   - Capture full-page screenshot into `$FLEXCREW_OUTPUT_DIR` to return visual evidence.
   - Assert that `page.on("console")` and `page.on("pageerror")` captured zero unhandled exceptions.

---

## 2. Package Structure
- `tasks/e2e_recon_act.md`: In-depth testing loop with resilience patterns.
- `references/locator_strategies.md`: Hierarchy of locator robustness (Roles > Labels > Text > TestIDs > CSS).

## Scope and routing

Use this skill to verify user-visible behavior with assertions, console/network evidence, and screenshots. Use `playwright` for reusable scripting patterns. Wait for an observed application-ready element rather than assuming network idle (streaming/polling apps may never become idle).
