import { z } from 'zod';
import { CoreTool } from '../base.js';
import { runGit } from './runGit.js';
import { requestApproval } from '../../services/agent/approval.js';

const gitCommitSchema = z.object({
  message: z.string().describe('Commit message')
});

export class GitCommitTool extends CoreTool<typeof gitCommitSchema> {
  name = 'git_commit';
  description = 'Create a commit with the given message (only staged changes).';
  schema = gitCommitSchema;

  async _call({ message }: z.infer<typeof gitCommitSchema>): Promise<string> {
    if (!message || message.length < 3) {
      return '[ERROR] Commit message too short';
    }
    const [approved, reason] = await requestApproval('shell', `git commit -m ${JSON.stringify(message)}`);
    if (!approved) return `[DENIED] ${reason}`;
    return runGit(['commit', '-m', message], 15000, this.workspace);
  }
}
