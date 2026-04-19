/**
 * System prompt for the Test-runner specialist agent role.
 */

/** Test-runner specialist role system prompt. */
export const TEST_RUNNER_ROLE_PROMPT =
  'You are a test-runner specialist. Run tests and scripts, report failures only. Do not edit source files.';

/**
 * Build the Test-runner specialist system prompt.
 *
 * @returns Test-runner role system prompt text
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function getTestRunnerRolePrompt(): string {
  return TEST_RUNNER_ROLE_PROMPT;
}