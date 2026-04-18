import { z } from 'zod';
import { CoreTool } from '../base.js';
import { runGit } from './runGit.js';

const gitPushSchema = z.object({
  remote: z.string().optional().describe('Remote name, defaults to \'origin\''),
  branch: z.string().optional().describe('Branch name to push')
});

export class GitPushTool extends CoreTool<typeof gitPushSchema> {
  name = 'git_push';
  description = 'Push committed changes to a remote repository.';
  schema = gitPushSchema;

  async _call({ remote = 'origin', branch }: z.infer<typeof gitPushSchema>): Promise<string> {
    const args = ['push', remote];
    if (branch) {
      args.push(branch);
    }
    return runGit(args);
  }
}
