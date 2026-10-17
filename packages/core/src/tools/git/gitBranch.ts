import { z } from 'zod';
import { CoreTool } from '../base.js';
import { runGit, validateGitArg } from './runGit.js';
import { requestApproval } from '../../services/agent/approval.js';

const gitBranchSchema = z.object({
  name: z.string().optional().describe('If provided, creates a branch with this name'),
  list: z.boolean().optional().describe('Whether to list local branches, defaults to true')
});

export class GitBranchTool extends CoreTool<typeof gitBranchSchema> {
  name = 'git_branch';
  description = 'List local branches or create a new branch.';
  schema = gitBranchSchema;

  async _call({ name }: z.infer<typeof gitBranchSchema>): Promise<string> {
    if (name) {
      const nameErr = validateGitArg(name, 'branch name');
      if (nameErr) return nameErr;
      const [approved, reason] = await requestApproval('shell', `git branch ${name}`);
      if (!approved) return `[DENIED] ${reason}`;
      return runGit(['branch', '--', name], 15000, this.workspace);
    }
    return runGit(['branch', '--list'], 15000, this.workspace);
  }
}
