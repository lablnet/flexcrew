import { z } from 'zod';
import { CoreTool } from '../base.js';
import { getScopedParentAgentContext } from '../../agent/parentContext.js';
import { requestApproval } from '../../services/agent/approval.js';
import {
  applyEditProposal,
  proposeReplacement,
  getEditProposal,
  consumeEditProposal,
  checkEditProposal,
} from '../../services/workspace/editProposals.js';

const applyProposedEditSchema = z.object({
  proposal_id: z.string().uuid().optional().describe('ID returned by propose_edit'),
  path: z.string().optional().describe('Relative file path for a direct single-file replacement'),
  new_content: z.string().optional().describe('Complete content for a direct single-file replacement'),
}).strict();

export class ApplyProposedEditTool extends CoreTool<typeof applyProposedEditSchema> {
  name = 'apply_proposed_edit';
  description = 'Request approval for the exact stored diff and apply it by proposal_id if its source files still match. For a direct single-file replacement, supply path and new_content instead.';
  schema = applyProposedEditSchema;

  async _call(input: z.infer<typeof applyProposedEditSchema>): Promise<string> {
    const workspace = this.workspace;
    const context = getScopedParentAgentContext();
    const agent = context?.agent;
    const owner = agent ?? workspace;
    const session = agent?.sessionName;
    const { proposal_id, path, new_content } = input;
    try {
      let proposal;
      if (proposal_id !== undefined && path === undefined && new_content === undefined) {
        proposal = getEditProposal(workspace, owner, session, proposal_id);
      } else if (proposal_id === undefined && path !== undefined && new_content !== undefined) {
        proposal = proposeReplacement(workspace, path, new_content);
      } else {
        return '[ERROR] Supply proposal_id or both path and new_content.';
      }
      if (!proposal.files.length) return '[OK] No changes to apply.';
      checkEditProposal(workspace, proposal);
      const [approved, message] = await requestApproval('file_edit', proposal.diff, proposal.files.map((file) => file.path));
      if (!approved) return `[DENIED BY USER] ${message || 'Edit was denied.'}`;
      if (agent && (agent.sessionName !== session || agent.workspace !== workspace)) {
        return '[ERROR] Workspace or session changed while awaiting approval.';
      }
      return applyEditProposal(workspace, proposal, {
        onValidated: proposal_id ? () => consumeEditProposal(owner, proposal) : undefined,
        onWrite: context?.onFileWrite,
      });
    } catch (error) {
      return `[ERROR] Could not apply the edit: ${String(error)}`;
    }
  }
}
