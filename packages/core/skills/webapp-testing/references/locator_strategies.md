# Playwright Locator Preference Hierarchy

1. `page.get_by_role("button", name="Save")` (Highest resilience)
2. `page.get_by_label("Email")`
3. `page.get_by_placeholder("Search...")`
4. `page.get_by_test_id("submit-order")`
5. CSS/XPath selectors (Last resort; brittle to styling changes)

## Playwright Locator Hierarchy
1. `page.get_by_role()` (Highest resilience).
2. `page.get_by_label()`.
3. `page.get_by_placeholder()`.
4. `page.get_by_test_id()`.
