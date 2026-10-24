import { z } from 'zod';
import { CoreTool } from '../base.js';
import { runGit } from './runGit.js';

const gitDiffSchema = z.object({
  path: z.string().optional().describe('Optional relative path of the file/folder to diff')
});

export class GitDiffTool extends CoreTool<typeof gitDiffSchema> {
  name = 'git_diff';
  description = 'Show unstaged changes. Optionally for a specific file or directory.';
  schema = gitDiffSchema;

  async _call({ path: diffPath = '' }: z.infer<typeof gitDiffSchema>): Promise<string> {
    const args = ['diff'];
    if (diffPath) {
      args.push('--', diffPath);
    }
    return runGit(args, 15000, this.workspace);
  }
}
