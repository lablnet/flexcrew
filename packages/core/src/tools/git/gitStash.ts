import { z } from 'zod';
import { CoreTool } from '../base.js';
import { runGit } from './runGit.js';
import { requestApproval } from '../../services/agent/approval.js';

const gitStashSchema = z.object({
  message: z.string().optional().describe('Optional stash message'),
  include_untracked: z.boolean().optional().describe('Include untracked files (git stash -u)'),
});

export class GitStashTool extends CoreTool<typeof gitStashSchema> {
  name = 'git_stash';
  description = 'Stash current working tree changes (git stash push).';
  schema = gitStashSchema;

  async _call({
    message,
    include_untracked = false,
  }: z.infer<typeof gitStashSchema>): Promise<string> {
    const args = ['stash', 'push'];
    if (include_untracked) args.push('-u');
    if (message) args.push('-m', message);
    const [approved, reason] = await requestApproval('shell', `git ${args.join(' ')}`);
    if (!approved) return `[DENIED] ${reason}`;
    return runGit(args, 15000, this.workspace);
  }
}