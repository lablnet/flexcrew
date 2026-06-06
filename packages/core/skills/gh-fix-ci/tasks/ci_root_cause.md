# CI Failure Root Cause Playbook

1. **Parse CI Failure Logs**: Identify the failing step (lint, build, unit test, integration test).
2. **Isolate Root Cause**: Check if failure is deterministic (code regression) or non-deterministic (flaky test, network timeout).
3. **Reproduce Locally**: Replicate the exact command from GitHub Actions workflow locally.
4. **Apply Fix & Re-verify**: Commit minimal patch and verify green status.

## CI Root-Cause Diagnosis Playbook

### Step 1: Inspect Execution Logs
- Download full raw build log from GitHub Actions runner.
- Search for failure triggers: `FAIL`, `Error:`, `command failed with exit code`.

### Step 2: Determine Flakiness vs Deterministic Failure
- Check if the failure is timing-dependent (timeout on async promise).
- Run test in isolation 10 times locally: `for i in {1..10}; do pnpm test; done`.

### Step 3: Minimal Fix & CI Re-Run
- Fix root cause (e.g. increase timeout, await async promise, inject missing environment variable).
- Verify fix in a clean branch before pushing.
