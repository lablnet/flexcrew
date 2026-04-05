import { z } from 'zod';
import { CoreTool } from '../base.js';
import { runGit } from './runGit.js';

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
    return runGit(['commit', '-m', message]);
  }
}
