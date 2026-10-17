import { z } from 'zod';
import { CoreTool } from '../base.js';
import { runGit, validateGitArg } from './runGit.js';
import { requestApproval } from '../../services/agent/approval.js';

const gitCheckoutSchema = z.object({
  branch: z.string().describe('Branch name to checkout'),
  create: z.boolean().optional().describe('Whether to create a new branch (-b)')
});

export class GitCheckoutTool extends CoreTool<typeof gitCheckoutSchema> {
  name = 'git_checkout';
  description = 'Switch branches or create a new branch.';
  schema = gitCheckoutSchema;

  async _call({ branch, create = false }: z.infer<typeof gitCheckoutSchema>): Promise<string> {
    const branchErr = validateGitArg(branch, 'branch');
    if (branchErr) return branchErr;
    const args = ['checkout'];
    if (create) {
      args.push('-b');
    }
    args.push(branch);
    const [approved, reason] = await requestApproval('shell', `git ${args.join(' ')}`);
    if (!approved) return `[DENIED] ${reason}`;
    return runGit(args, 15000, this.workspace);
  }
}
