/**
 * The finish check: when a Code turn ends with work visibly left open, the chat is sent one short
 * automatic message that holds the agent to it. Two things count as left open:
 *
 * - its own task list still has unfinished items;
 * - it changed files and ran nothing afterwards that could show the change works.
 *
 * At most one check follows each message the user wrote, so it can never keep a chat going by
 * itself. Pure: the host supplies what happened in the turn and sends the message through the
 * chat's normal queue, like a typed one, so approvals and limits apply as usual.
 */
import { EDIT_TOOLS } from '../../agent/constants.js';
import type { TaskTodo } from '../../types/taskTodo.js';
import { isAutoCheckMessage } from '../design/autoCheck.js';

/** Marks the message as ours, so it is shown as a notice and never answered with another check. */
export const FINISH_CHECK_PREFIX = '[Finish check]';

/** Tools that change files. */
const CHANGING_TOOLS: ReadonlySet<string> = new Set<string>([...EDIT_TOOLS, 'undo_shell_edit']);

/**
 * Tools whose result can show whether a change works: running something, or looking at the
 * running app. A specialist counts, since it may have run the tests.
 */
const CHECKING_TOOLS: ReadonlySet<string> = new Set([
  'run_shell', 'sandboxed_run', 'run_tests', 'typecheck', 'lint', 'run_project_script',
  'web_browser', 'app_control', 'compare_to_design', 'preview_logs', 'datahub_browser',
  'spawn_subagent', 'message_subagent', 'start_background_task', 'get_background_task_output',
]);

/** To-do items named in the message. */
const LISTED_TODOS = 5;

export interface FinishCheckInput {
  /** The "check the work before finishing" setting. */
  enabled: boolean;
  /** Code chats only: that is where files change and checks can run. */
  isCodeChat: boolean;
  /** The chat's task list when the turn ended. */
  todos: readonly Pick<TaskTodo, 'content' | 'status'>[];
  /** The names of the tools the turn called, in order. */
  toolCalls: readonly string[];
  /** The message that started the turn. */
  turnMessage: string;
  /** The agent's last reply of the turn. */
  finalReply: string;
  /** Plan mode: nothing may change, so there is nothing to finish or verify. */
  planMode: boolean;
}

export function isFinishCheckMessage(text: string): boolean {
  return text.trimStart().startsWith(FINISH_CHECK_PREFIX);
}

/** Whether the turn changed files and called nothing afterwards that could check the change. */
export function changedWithoutChecking(toolCalls: readonly string[]): boolean {
  let lastChange = -1;
  toolCalls.forEach((name, index) => { if (CHANGING_TOOLS.has(name)) lastChange = index; });
  return lastChange >= 0 && !toolCalls.slice(lastChange + 1).some((name) => CHECKING_TOOLS.has(name));
}

/**
 * The message to send, or null when no check is due.
 *
 * @param input What the turn did and how the chat stands
 */
export function decideFinishCheck(input: FinishCheckInput): string | null {
  if (!input.enabled || !input.isCodeChat || input.planMode) return null;
  // One check per message of the user: the turn our own message started is never checked again.
  // Nor is a turn another automatic message started (the design check): one nudge per message of the user in all.
  if (isFinishCheckMessage(input.turnMessage) || isAutoCheckMessage(input.turnMessage) || input.turnMessage.trimStart().startsWith('/')) return null;
  // The agent ended on a question: it is waiting for the user, not finished.
  if (/\?\s*$/.test(input.finalReply.trim())) return null;

  const open = input.todos.filter((todo) => todo.status === 'pending' || todo.status === 'in_progress');
  const unchecked = changedWithoutChecking(input.toolCalls);
  if (open.length === 0 && !unchecked) return null;

  const parts: string[] = [];
  if (open.length > 0) {
    const listed = open.slice(0, LISTED_TODOS).map((todo) => `- ${todo.content.replace(/\s+/g, ' ').trim().slice(0, 160)}`);
    if (open.length > LISTED_TODOS) listed.push(`- and ${open.length - LISTED_TODOS} more`);
    parts.push(
      `Your task list still has ${open.length} unfinished item${open.length === 1 ? '' : 's'}:\n${listed.join('\n')}\nFinish them now. Mark an item that no longer applies as cancelled and say why.`,
    );
  }
  if (unchecked) {
    parts.push(
      'You changed files and ran nothing afterwards to check the change. Run the smallest check that shows it works (the tests it touches, a typecheck, or the page in the preview), fix what it finds and report the result.',
    );
  }
  parts.push('If you are blocked or nothing can be checked here, say so in one sentence and stop. Do not repeat what you already told me.');
  return `${FINISH_CHECK_PREFIX} ${parts.join('\n\n')}`;
}

/** One line for the user in place of the full message. */
export function finishCheckSummary(text: string): string {
  const todos = text.includes('Your task list still has');
  const unchecked = text.includes('ran nothing afterwards to check');
  if (todos && unchecked) return 'Finish check: asked the agent to finish its task list and check its change';
  if (todos) return 'Finish check: asked the agent to finish its task list';
  return 'Finish check: asked the agent to check its change';
}
