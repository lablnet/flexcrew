# Autonomous E2E WebApp Testing Playbook

1. **Reconnaissance**: Inspect DOM landmarks, form inputs, and buttons via accessibility tree.
2. **Action Execution**: Execute user clicks, inputs, and navigations using semantic locators.
3. **Assertion**: Verify visual state transitions and assert zero unhandled console errors.

## Autonomous WebApp E2E Testing Playbook

### Step 1: Reconnaissance
- Navigate to target URL and inspect the page accessibility tree.
- Identify interactable controls via accessible roles (`role="button"`, `role="textbox"`).

### Step 2: Interaction Execution
- Perform user actions using auto-waiting locators (`click()`, `fill()`).
- Fill form fields sequentially and submit forms.

### Step 3: Verification & Assertion
- Assert visual presence of expected post-conditions (e.g. success alerts, updated counts).
- Capture screenshot and verify zero unhandled exceptions in browser console.
