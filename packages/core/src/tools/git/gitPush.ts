import { z } from 'zod';
import { CoreTool } from '../base.js';
import { runGit, validateGitArg } from './runGit.js';
import { requestApproval } from '../../services/agent/approval.js';

const gitPushSchema = z.object({
  remote: z.string().optional().describe('Remote name, defaults to \'origin\''),
  branch: z.string().optional().describe('Branch name to push')
});

export class GitPushTool extends CoreTool<typeof gitPushSchema> {
  name = 'git_push';
  description = 'Push committed changes to a remote repository.';
  schema = gitPushSchema;

  async _call({ remote = 'origin', branch }: z.infer<typeof gitPushSchema>): Promise<string> {
    const remoteErr = validateGitArg(remote, 'remote');
    if (remoteErr) return remoteErr;
    if (branch) {
      const branchErr = validateGitArg(branch, 'branch');
      if (branchErr) return branchErr;
    }
    const args = ['push', '--', remote];
    if (branch) {
      args.push(branch);
    }
    const [approved, reason] = await requestApproval('shell', `git ${args.join(' ')}`);
    if (!approved) return `[DENIED] ${reason}`;
    return runGit(args, 15000, this.workspace);
  }
}
