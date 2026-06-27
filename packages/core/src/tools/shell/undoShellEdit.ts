import { z } from 'zod';
import { getScopedParentAgentContext } from '../../agent/parentContext.js';
import { requestApproval } from '../../services/agent/approval.js';
import { applyEditProposal } from '../../services/workspace/editProposals.js';
import { checkShellUndo, consumeShellUndo, getShellUndo } from '../../services/workspace/shellEdits.js';
import { CoreTool } from '../base.js';

const schema = z.object({ undo_id: z.string().uuid().describe('Undo ID returned by run_shell with track_files') }).strict();

export class UndoShellEditTool extends CoreTool<typeof schema> {
  name = 'undo_shell_edit';
  description = 'Review and undo the latest tracked shell text edits in this Build session. Use only when the user requests undo.';
  schema = schema;

  async _call({ undo_id }: z.infer<typeof schema>): Promise<string> {
    const context = getScopedParentAgentContext();
    if (context?.agentMode !== 'build' || context.role !== 'coding' || context.agent.config.isSubagent) {
      return '[ERROR] Shell undo is available in primary Build sessions.';
    }
    const { agent } = context;
    const session = agent.sessionName;
    const workspace = this.workspace;
    try {
      const undo = getShellUndo(workspace, agent, session, undo_id);
      checkShellUndo(workspace, agent, undo);
      const [approved, message] = await requestApproval('file_edit', undo.proposal.diff, undo.proposal.files.map((file) => file.path));
      if (!approved) return `[DENIED BY USER] ${message || 'Undo was denied.'}`;
      if (agent.sessionName !== session || agent.workspace !== workspace) {
        return '[ERROR] Workspace or session changed while awaiting approval.';
      }
      checkShellUndo(workspace, agent, undo);
      return applyEditProposal(workspace, undo.proposal, {
        action: 'Undid shell edits',
        onValidated: () => consumeShellUndo(agent, undo),
        onWrite: context.onFileWrite,
      });
    } catch (error) {
      return `[ERROR] Could not undo shell edits: ${String(error)}`;
    }
  }
}
