/**
 * Running a tool's command without cutting it off: on the host, where the chat can be told later,
 * a command that is still running at its time limit continues as a background task, and a command
 * can be started in the background on purpose. The one place `run_shell` and the workflow tools
 * (tests, typecheck, lint, project scripts) share for this.
 *
 * Commands in the VM, in Docker and on another machine are unchanged: they are stopped at their
 * time limit, because nothing there can hand a running command over.
 */
import { resolveExecutionTier } from '../../execution/executionRouter.js';
import { evaluateCommandPolicy } from '../../execution/commandPolicy.js';
import { executeToolCommand, resolveToolAgentConfig } from '../../execution/toolContext.js';
import { getScopedParentAgentContext } from '../../agent/parentContext.js';
import { movedToBackgroundText, startedInBackgroundText } from '../../prompts/tools/shell/runShell.js';
import { hostWakesChats } from '../../services/agent/backgroundWork.js';
import { adoptRunningCommand, startBackgroundCommand, type BackgroundCommandRequest } from '../../services/tasks/backgroundCommands.js';
import type { CommandResult, RunningCommand } from '../../types/execution.js';
import { owningSessionName } from '../../utils/sessionNames.js';
import type { Workspace } from '../../workspace/Workspace.js';

/** The command as a background request of the calling chat; a subagent's command reports to the chat it works for. */
function requestOf(command: string, workspace: Workspace): BackgroundCommandRequest {
  const context = getScopedParentAgentContext();
  return { command, root: workspace.root, owner: context ? owningSessionName(context.agent) : undefined };
}

/** Whether commands of this workspace run on the host, the only place a running command can be handed over. */
export function runsOnHost(workspace: Workspace): boolean {
  const config = resolveToolAgentConfig(workspace);
  return !workspace.remote && config.agentMode !== 'cowork' && config.role !== 'cowork'
    && resolveExecutionTier(config) === 'host';
}

/** Reject a new background command before it reaches the host launcher. */
export function backgroundCommandRejection(command: string, workspace: Workspace, tool: 'run_in_background' | 'start_background_task'): string | null {
  if (!runsOnHost(workspace)) return `[ERROR] ${tool} is for commands that run on this computer (host only). Run this command normally.`;
  const policyError = evaluateCommandPolicy(command, resolveToolAgentConfig(workspace));
  return policyError ? `[POLICY BLOCKED] ${policyError}` : null;
}

export interface LongCommandOutcome {
  result: CommandResult;
  /** Set when the command passed its time limit and now runs in the background: what to tell the model. */
  moved?: string;
}

/**
 * Run a command and wait for it up to its time limit. Where the chat can be told later, a command
 * still running then is kept as a background task instead of being stopped.
 *
 * @param command The shell command, already approved
 * @param workspace Where it runs
 * @param timeoutSeconds How long the caller waits
 * @param network Whether the user approved internet for it (VM only)
 */
export async function runKeepingLongCommand(command: string, workspace: Workspace, timeoutSeconds: number, network = false): Promise<LongCommandOutcome> {
  const request = requestOf(command, workspace);
  const keepRunning = runsOnHost(workspace) && request.owner && hostWakesChats()
    ? (running: RunningCommand): CommandResult => ({ exitCode: 0, stdout: running.stdout, stderr: running.stderr, tier: 'host', backgroundTaskId: adoptRunningCommand(request, running).id })
    : undefined;
  const result = await executeToolCommand(command, workspace, timeoutSeconds, undefined, network, keepRunning);
  if (!result.backgroundTaskId) return { result };
  return { result, moved: movedToBackgroundText({ taskId: result.backgroundTaskId, timeoutSeconds, output: [result.stdout, result.stderr].filter(Boolean).join('\n') }) };
}

/**
 * Start a command in the background and return at once.
 *
 * @param command The shell command, already approved
 * @param workspace Where it runs; it must run on the host
 * @returns What to tell the model
 */
export async function startInBackground(command: string, workspace: Workspace): Promise<string> {
  const rejection = backgroundCommandRejection(command, workspace, 'run_in_background');
  if (rejection) return rejection;
  try {
    return startedInBackgroundText((await startBackgroundCommand(requestOf(command, workspace))).id, hostWakesChats());
  } catch (error) {
    return `[ERROR] The command could not be started: ${error instanceof Error ? error.message : String(error)}`;
  }
}
