---
name: playwright
description: Browser automation, web scraping, and E2E regression testing with Playwright. Use when scripting headless browser flows, capturing visual snapshots, intercepting network requests, or automating web form submissions.
agents: [coding, datahub]
runtime: python
requires: [playwright]
network: true
allowed-tools: [read_file, write_file, edit_file, run_skill_script]
---

# Playwright Browser Automation Skill

This skill governs programmatic web automation and headless browser operations using Microsoft Playwright in Python or TypeScript.

---

## 1. Robust Automation Commandments

1. **Prefer Web-First Assertions**:
   - Use built-in auto-waiting assertions (`expect(locator).to_be_visible()`) instead of arbitrary fixed sleeps (`time.sleep(5)`).
2. **Page Object Model (POM)**:
   - Encapsulate page selectors and actions into dedicated page classes to keep test logic decoupled from markup.
3. **Network Interception**:
   - Use `page.route()` to mock heavy external third-party tracking scripts or simulate 500 error scenarios.

---

## 2. Package Structure
- `tasks/browser_automation.md`: Detailed browser session scripting guidelines.
- `references/page_object_patterns.md`: Page Object Model patterns for large applications.

## Scope and routing

Use this skill for browser scripting and reusable automation primitives. Use `webapp-testing` for an end-to-end test plan with assertions and evidence. In DataHub, use only its native visible browser and supported templates; this guide does not authorize Playwright, filesystem access, or shell execution there.
