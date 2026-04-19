/** Tool description for plan_task. */
export const PLAN_TASK_TOOL_DESCRIPTION =
  'Break a complex goal into 3-8 ordered subtasks with suggested specialist roles. Returns a JSON plan.';

/**
 * Build the side-question prompt for plan_task decomposition.
 *
 * @param goal Outcome the primary agent should plan toward
 * @returns Prompt text for the planning side question
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function getPlanTaskPrompt(goal: string): string {
  return [
    'Break this goal into 3-8 subtasks for a multi-agent system.',
    'Return ONLY a JSON array of objects: { "task": string, "role": "coding"|"cowork"|"research"|"review"|"test-runner" }',
    `Goal: ${goal}`,
  ].join('\n');
}