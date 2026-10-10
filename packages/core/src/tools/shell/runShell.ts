import { mentionsProtectedSkillPath, redactSkillText } from '../../services/skills/SkillProtection.js';
import { z } from 'zod';
import { CoreTool } from '../base.js';
import { currentToolSignal } from '../../services/agent/interrupt.js';
import { requestApproval } from '../../services/agent/approval.js';
import { formatCommandResult, resolveExecutionTier } from '../../execution/executionRouter.js';
import { executeToolCommand, resolveToolAgentConfig } from '../../execution/toolContext.js';
import { getScopedParentAgentContext } from '../../agent/parentContext.js';
import { hostWakesChats } from '../../services/agent/backgroundWork.js';
import { adoptRunningCommand, startBackgroundCommand } from '../../services/tasks/backgroundCommands.js';
import { RUN_SHELL_TOOL_DESCRIPTION, movedToBackgroundText, startedInBackgroundText } from '../../prompts/tools/shell/runShell.js';
import type { CommandResult, RunningCommand } from '../../types/execution.js';
import { owningSessionName } from '../../utils/sessionNames.js';
import { beginShellTracking, captureShellTargets, recordShellEdits } from '../../services/workspace/shellEdits.js';

const runShellSchema = z.object({
  network: z.boolean().optional().describe('Request internet for this VM command; requires explicit user approval. Defaults to offline.'),
  command: z.string().describe('Shell command to execute'),
  timeout: z.number().optional().describe('Command timeout in seconds, defaults to 30. On the host, a command still running then continues in the background.'),
  run_in_background: z.boolean().optional().describe('Host only. Start the command and return at once; you are told when it ends. For commands that take long or never end by themselves.'),
  track_files: z.array(z.string()).min(1).max(20).optional()
    .describe('Build only. Array of explicit workspace-relative file paths, one per target. Use no glob patterns or command expressions'),
});

export class RunShellTool extends CoreTool<typeof runShellSchema> {
  name = 'run_shell';
  description = RUN_SHELL_TOOL_DESCRIPTION;
  schema = runShellSchema;

  async _call({ command, timeout = 30, network = false, track_files, run_in_background = false }: z.infer<typeof runShellSchema>): Promise<string> {
    const ws = this.workspace;
    if (mentionsProtectedSkillPath(command, ws.root)) return '[ERROR] General shell tools cannot access private skill packages.';
    const config = resolveToolAgentConfig(ws);
    const context = getScopedParentAgentContext();
    if (track_files && (context?.agentMode !== 'build' || context.role !== 'coding' || config.isSubagent)) {
      return '[ERROR] Shell edit tracking is available in primary Build sessions.';
    }
    if (track_files && resolveExecutionTier(config) !== 'host') {
      return '[ERROR] Shell edit tracking requires host execution.';
    }

    const onHost = resolveExecutionTier(config) === 'host';
    if (run_in_background && (!onHost || track_files)) {
      return '[ERROR] run_in_background is for host commands without track_files. Run this command normally.';
    }

    const session = context?.agent.sessionName;
    if (track_files) {
      try {
        captureShellTargets(ws, track_files);
      } catch (error) {
        return `[ERROR] Could not track shell edits: ${String(error)}`;
      }
    }

    if (config.agentMode !== 'cowork' && config.role !== 'cowork') {
      const [approved, message] = await requestApproval('shell', command);
      if (!approved) {
        return `[DENIED BY USER] ${message || 'Shell command execution was denied.'}`;
      }
    }

    if (network) {
      // Reuse the explicit VM-network gate: Act mode and subagents cannot bypass it.
      const [approved, message] = await requestApproval('skill_network',
        `Allow internet access for this VM command? It may send workspace data to external services and reach the local network.\n${command}`);
      if (!approved) return `[DENIED BY USER] ${message || 'VM internet access was denied.'}`;
    }
    if (track_files && context && session !== undefined) {
      const { agent } = context;
      if (agent.sessionName !== session || agent.workspace !== ws) {
        return '[ERROR] Workspace or session changed while awaiting approval.';
      }
      const signal = currentToolSignal();
      let endTracking: (() => void) | undefined;
      try {
        endTracking = beginShellTracking(ws);
        const before = captureShellTargets(ws, track_files);
        let output: string;
        try {
          const result = await executeToolCommand(command, ws, timeout, undefined, network);
          if (result.tier !== 'host') return redactSkillText(formatCommandResult(command, result));
          output = formatCommandResult(command, result);
        } catch (error) {
          output = `[ERROR] Shell execution failed: ${String(error)}`;
        }
        const changes = recordShellEdits(ws, agent, session, before, context.onFileWrite);
        signal?.throwIfAborted();
        return redactSkillText(`${output}\n${changes}`);
      } catch (error) {
        signal?.throwIfAborted();
        return `[ERROR] Could not track shell edits: ${String(error)}`;
      } finally {
        endTracking?.();
      }
    }
    // The chat that is told when a background command ends; a subagent's command reports to the chat it works for.
    const background = { command, root: ws.root, owner: context ? owningSessionName(context.agent) : undefined };
    if (run_in_background) {
      try {
        return startedInBackgroundText((await startBackgroundCommand(background)).id, hostWakesChats());
      } catch (error) {
        return `[ERROR] Shell execution failed: ${error instanceof Error ? error.message : String(error)}`;
      }
    }
    // Where the agent can be told later, a command that outlasts its timeout is kept, not stopped.
    const keepRunning = onHost && background.owner && hostWakesChats()
      ? (running: RunningCommand): CommandResult => ({ exitCode: 0, stdout: running.stdout, stderr: running.stderr, tier: 'host', backgroundTaskId: adoptRunningCommand(background, running).id })
      : undefined;
    const result = await executeToolCommand(command, ws, timeout, undefined, network, keepRunning);
    if (result.tier === 'vm-unavailable') {
      return result.stderr;
    }
    if (result.backgroundTaskId) {
      return redactSkillText(movedToBackgroundText({ taskId: result.backgroundTaskId, timeoutSeconds: timeout, output: [result.stdout, result.stderr].filter(Boolean).join('\n') }));
    }
    return redactSkillText(formatCommandResult(command, result));
  }
}
