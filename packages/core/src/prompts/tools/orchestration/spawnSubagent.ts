/**
 * Everything the model is told about subagents: when to start one, how to run several at once,
 * how to brief one, and what a subagent itself is told. Kept together so the three texts agree.
 */
import { DELEGABLE_ROLES, DELEGABLE_ROLE_GUIDE, MAX_PARALLEL_SUBAGENTS } from '../../../agent/delegableRoles.js';

const ROLE_LINES = DELEGABLE_ROLES.map((role) => `- ${role}: ${DELEGABLE_ROLE_GUIDE[role]}`).join('\n');

/** Tool description for spawn_subagent. */
export const SPAWN_SUBAGENT_TOOL_DESCRIPTION = `Run a subtask in a separate specialist agent (a subagent) that has its own context, and get back its report.

When to use:
- The work has independent parts: several folders, apps or versions to review or compare, backend and frontend, many files to audit. Start one subagent per part.
- Answering means searching or reading many files and you only need the conclusion, not the file contents.
- A specialist fits the step: a read-only audit, web research, running the tests.

When not to use: the task takes a few tool calls, the file or symbol is already known, or the step needs the result of another step. Do those yourself.

Running several: put every independent spawn_subagent call in the SAME message. They run at the same time (${MAX_PARALLEL_SUBAGENTS} at once; more than that wait their turn). When they return, read every report and write the combined answer yourself: the user does not see the reports. Subagents that edit files must each work on different files.

Writing the task: the subagent sees nothing of this conversation. State the goal, the exact folders or files to look at, what is already known or ruled out, and what the report must contain (for example each finding with the file path and line that shows it).

Roles:
${ROLE_LINES}

In a connector chat only integration, email, calendar, meetings and crm are permitted; they inherit workspace access and tool restrictions.`;

/**
 * The delegation rule in the Code and Cowork role prompts. A tool description alone is read only
 * when the model already considers the tool; this puts the habit into the role itself.
 */
export const SUBAGENT_DELEGATION_RULE =
  'Use subagents for broad work. When a request has independent parts (several folders, apps or versions to review or compare, backend and frontend, a large audit) or needs reading many files, call spawn_subagent once per part, all in the same message so they run at the same time, then combine their reports into your own answer. ' +
  'Pick the role by the job: explore to find and read code, review for read-only audits, research for the web, test-runner to run tests. ' +
  'Do small tasks yourself (a few tool calls, a file you already know), and never hand off the final answer: you write it.';

/**
 * What a subagent is told around its task. It works for another agent, has a fixed number of
 * rounds, and its last message is the only thing that travels back.
 *
 * @param task The task the parent wrote
 * @param rounds Tool rounds the subagent may use
 */
export function subagentBrief(task: string, rounds: number): string {
  return [
    'You are a subagent working for another agent, not for the user. Do the task below with your tools now. Do not ask questions and do not stop at a plan.',
    `You have about ${rounds} tool rounds. Call several tools in one message when the calls are independent, and keep the last rounds for your report.`,
    'End with one final report. It is the only thing the other agent receives, so it must stand on its own: what you found, each claim with the file path (and line when you can) that shows it, and what you could not check.',
    '',
    'Task:',
    task,
  ].join('\n');
}

/** Asked of a subagent that ran out of rounds, so its work so far still comes back as a report. */
export const SUBAGENT_FINAL_REPORT_REQUEST =
  'You are out of tool rounds. Do not call any tool. Write your final report now from what you already found: each claim with its file path, and a clear list of what you did not get to.';
