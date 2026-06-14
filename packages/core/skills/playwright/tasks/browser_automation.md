# Playwright Browser Automation Scripting Playbook

Guidelines for writing resilient, maintainable browser automation scripts.

---

## 1. Core Scripting Workflow
1. **Initialize Browser Context**: Always use an isolated context (`browser.new_context()`) with explicit viewport dimensions (1280x800).
2. **Semantic Locators**:
   - `page.get_by_role("button", name="Submit")`
   - `page.get_by_label("Username")`
   - `page.get_by_placeholder("Search...")`
   - `page.get_by_test_id("checkout-cta")`
3. **Auto-Waiting Assertions**:
   - Never write arbitrary sleep delays (`time.sleep(5)`).
   - Use built-in web assertions: `expect(locator).to_be_visible()`, `expect(locator).to_have_text(...)`.
4. **Artifact Capture on Failure**:
   - Automatically capture screenshot and trace file if an unhandled assertion failure occurs.
