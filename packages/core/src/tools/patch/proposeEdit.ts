import { z } from 'zod';
import { CoreTool } from '../base.js';
import { getScopedParentAgentContext } from '../../agent/parentContext.js';
import {
  MAX_PATCH_LENGTH,
  proposeReplacement,
  proposeUnifiedDiff,
  rememberEditProposal,
} from '../../services/workspace/editProposals.js';

const proposeEditSchema = z.object({
  path: z.string().optional().describe('Relative path for a single-file replacement'),
  new_content: z.string().optional().describe('Full new content for a single-file replacement'),
  unified_diff: z.string().min(1).max(MAX_PATCH_LENGTH).optional()
    .describe('Unified diff modifying existing workspace files with a/ and b/ path headers'),
}).strict();

export class ProposeEditTool extends CoreTool<typeof proposeEditSchema> {
  name = 'propose_edit';
  description = 'Preview a single-file replacement (path and new_content) or a multi-file patch (unified_diff) without writing. Pass the returned proposal_id to apply_proposed_edit.';
  schema = proposeEditSchema;

  async _call(input: z.infer<typeof proposeEditSchema>): Promise<string> {
    const workspace = this.workspace;
    const agent = getScopedParentAgentContext()?.agent;
    const { path, new_content, unified_diff } = input;
    try {
      let proposal;
      if (unified_diff !== undefined && path === undefined && new_content === undefined) {
        proposal = proposeUnifiedDiff(workspace, unified_diff);
      } else if (unified_diff === undefined && path !== undefined && new_content !== undefined) {
        proposal = proposeReplacement(workspace, path, new_content);
      } else {
        return '[ERROR] Supply unified_diff or both path and new_content.';
      }
      if (!proposal.files.length) return '[OK] No changes to propose.';
      rememberEditProposal(workspace, agent ?? workspace, agent?.sessionName, proposal);
      return `Proposal ID: ${proposal.id}\n\n\`\`\`diff\n${proposal.diff}\`\`\``;
    } catch (error) {
      return `[ERROR] Could not preview the edit: ${String(error)}`;
    }
  }
}
