import { z } from 'zod';
import { CoreTool } from '../base.js';
import { runGit } from './runGit.js';

const gitStashPopSchema = z.object({
  index: z.number().optional().describe('Stash index to pop, defaults to 0 (most recent)'),
});

export class GitStashPopTool extends CoreTool<typeof gitStashPopSchema> {
  name = 'git_stash_pop';
  description = 'Apply and remove the most recent stash (git stash pop).';
  schema = gitStashPopSchema;

  async _call({ index = 0 }: z.infer<typeof gitStashPopSchema>): Promise<string> {
    return runGit(['stash', 'pop', `stash@{${index}}`]);
  }
}