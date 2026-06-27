import { mentionsProtectedSkillPath, redactSkillText } from '../../services/skills/SkillProtection.js';
import { z } from 'zod';
import { CoreTool } from '../base.js';
import { currentToolSignal } from '../../services/agent/interrupt.js';
import { requestApproval } from '../../services/agent/approval.js';
import { formatCommandResult, resolveExecutionTier } from '../../execution/executionRouter.js';
import { executeToolCommand, resolveToolAgentConfig } from '../../execution/toolContext.js';
import { getScopedParentAgentContext } from '../../agent/parentContext.js';
import { beginShellTracking, captureShellTargets, recordShellEdits } from '../../services/workspace/shellEdits.js';

const runShellSchema = z.object({
  network: z.boolean().optional().describe('Request internet for this VM command; requires explicit user approval. Defaults to offline.'),
  command: z.string().describe('Shell command to execute'),
  timeout: z.number().optional().describe('Command timeout in seconds, defaults to 30'),
  track_files: z.array(z.string()).min(1).max(20).optional()
    .describe('Build only. Array of explicit workspace-relative file paths, one per target. Use no glob patterns or command expressions'),
});

export class RunShellTool extends CoreTool<typeof runShellSchema> {
  name = 'run_shell';
  description =
    'Execute a shell command. In Cowork mode commands run in an isolated VM. In Build mode they run on the host with approval. VM internet is off by default; set network=true to request user approval for this command.';
  schema = runShellSchema;

  async _call({ command, timeout = 30, network = false, track_files }: z.infer<typeof runShellSchema>): Promise<string> {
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
    const result = await executeToolCommand(command, ws, timeout, undefined, network);
    if (result.tier === 'vm-unavailable') {
      return result.stderr;
    }
    return redactSkillText(formatCommandResult(command, result));
  }
}
