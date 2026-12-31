import { z } from 'zod';
import { CoreTool } from '../base.js';
import { getParentAgentContext } from '../../agent/parentContext.js';
import { startBackgroundCommand } from '../../services/tasks/backgroundCommands.js';
import { requestApproval } from '../../services/agent/approval.js';
import { owningSessionName } from '../../utils/sessionNames.js';
import { backgroundCommandRejection } from '../workflow/longCommand.js';

const startBackgroundTaskSchema = z.object({
  command: z.string().describe('The shell command to execute in the background')
});

export class StartBackgroundTaskTool extends CoreTool<typeof startBackgroundTaskSchema> {
  name = 'start_background_task';
  description = 'Run an approved shell command on the host in the background (detached). Not available for Cowork or remote/sandboxed execution. Logs output to ~/.flexcrew/projects/<project>/tasks/<task_id>.log. Returns the task ID. When the command ends by itself you are told, in a message that starts with "[Background work finished]" and carries the end of its output, so do not poll it or wait for it.';
  schema = startBackgroundTaskSchema;

  async _call({ command }: z.infer<typeof startBackgroundTaskSchema>): Promise<string> {
    const workspace = this.workspace;
    const rejection = backgroundCommandRejection(command, workspace, 'start_background_task');
    if (rejection) return rejection;
    const [approved, message] = await requestApproval('shell', command);
    if (!approved) return `[DENIED BY USER] ${message || 'Shell command execution was denied.'}`;

    // The execution tier may have changed while awaiting the user's decision.
    const launchRejection = backgroundCommandRejection(command, workspace, 'start_background_task');
    if (launchRejection) return launchRejection;
    // The chat to tell when the command ends; a subagent's command reports to the chat it works for.
    const parent = getParentAgentContext();
    try {
      const task = await startBackgroundCommand({ command, root: workspace.root, owner: parent ? owningSessionName(parent.agent) : undefined });
      return `[OK] Started background task: ${task.id} (PID: ${task.pid}). Logs are stored in ~/.flexcrew/projects/.../tasks/${task.id}.log`;
    } catch (error) {
      return `[ERROR] Failed to start background task: ${error instanceof Error ? error.message : String(error)}`;
    }
  }
}
