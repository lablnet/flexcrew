export function getPlanningPrompt(task: string): string {
  return `You are in planning mode. Propose a structured, step-by-step approach to accomplish the following task:
"${task}"

Draft the plan in a clear markdown format. Explain:
1. What files will be modified or created.
2. The architectural approach.
3. Steps to verify and test the change.

Return ONLY the proposed plan. Do not execute any tools yet.`;
}

export const planPrompt = getPlanningPrompt