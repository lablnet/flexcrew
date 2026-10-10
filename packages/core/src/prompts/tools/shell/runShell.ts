/**
 * What the model is told about running shell commands: the tool description, the rule for
 * commands that take long, and the texts for a command that is running in the background.
 */

/** Tool description for run_shell. */
export const RUN_SHELL_TOOL_DESCRIPTION =
  'Execute a shell command. In Cowork mode commands run in an isolated VM. In Build mode they run on the host with approval. VM internet is off by default; set network=true to request user approval for this command. ' +
  'On the host, a command that is still running at its timeout is not stopped: it continues in the background and you are told when it ends. Set run_in_background for a command you already know takes long (a dev server, a watcher, a full build or test run you do not need to wait for).';

/**
 * The rule in the Code role prompt. A tool description alone is read only when the model already
 * considers the tool; this puts the habit into the role itself.
 */
export const LONG_COMMAND_RULE =
  'Do not sit and wait on long commands. Give run_shell a timeout that fits the command (a few minutes for an install, a build or a full test run), or set run_in_background when you can do other work meanwhile or the command never ends by itself (a dev server, a watcher). ' +
  'run_tests and run_project_script take run_in_background as well, and like typecheck and lint they are not cut off at their timeout. A host command that passes its timeout keeps running in the background. Either way you are told when it ends, in a message that starts with "[Background work finished]" and carries the end of its output: never poll it, sleep or run it again. ' +
  'Carry on with other work, or tell the user what is running and end your turn. Read its output so far with get_background_task_output only when you need it to go on, and stop it with stop_background_task when it is no longer needed. To continue when a background command prints something (a server saying it is ready), use watch_background_task; to look at something outside your control again later (a deploy, a CI run), use wake_me_later.';

/** How the agent learns what a background command printed, depending on whether the host can tell it. */
function howItReports(toldWhenDone: boolean): string {
  return toldWhenDone
    ? 'You will be told when it ends, in a message that starts with "[Background work finished]". Do not wait for it, poll it or run it again.'
    : 'This host cannot tell you when it ends: read its output with get_background_task_output when you need it.';
}

/**
 * What run_shell returns for a command started in the background.
 *
 * @param taskId The background task
 * @param toldWhenDone Whether the host tells the agent when it ends
 */
export function startedInBackgroundText(taskId: string, toldWhenDone: boolean): string {
  return `[STARTED] The command is running in the background as ${taskId}. ${howItReports(toldWhenDone)}`;
}

/** Characters of the output so far shown when a command moves to the background. */
const OUTPUT_SO_FAR_CHARS = 4_000;

/**
 * What run_shell returns for a command that passed its timeout and now continues in the background.
 *
 * @param input The task, the timeout it passed and what it printed so far
 */
export function movedToBackgroundText(input: { taskId: string; timeoutSeconds: number; output: string }): string {
  const output = input.output.trim();
  return [
    `[MOVED TO BACKGROUND] The command was still running after ${input.timeoutSeconds} seconds, so it was not stopped: it continues in the background as ${input.taskId}. ${howItReports(true)}`,
    output ? `Its output so far (the end):\n${output.slice(-OUTPUT_SO_FAR_CHARS)}` : 'It has printed nothing so far.',
  ].join('\n');
}
