import { z } from 'zod';
import { CoreTool } from '../base.js';
import { runGit } from './runGit.js';

const gitBranchSchema = z.object({
  name: z.string().optional().describe('If provided, creates a branch with this name'),
  list: z.boolean().optional().describe('Whether to list local branches, defaults to true')
});

export class GitBranchTool extends CoreTool<typeof gitBranchSchema> {
  name = 'git_branch';
  description = 'List local branches or create a new branch.';
  schema = gitBranchSchema;

  async _call({ name, list = true }: z.infer<typeof gitBranchSchema>): Promise<string> {
    if (name) {
      return runGit(['branch', name]);
    }
    return runGit(['branch', '--list']);
  }
}
