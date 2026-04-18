import { z } from 'zod';
import { CoreTool } from '../base.js';
import { runGit } from './runGit.js';

const gitLogSchema = z.object({
  n: z.number().optional().describe('Maximum number of commits to show, defaults to 10')
});

export class GitLogTool extends CoreTool<typeof gitLogSchema> {
  name = 'git_log';
  description = 'Show recent git commits.';
  schema = gitLogSchema;

  async _call({ n = 10 }: z.infer<typeof gitLogSchema>): Promise<string> {
    const limit = Math.max(1, Math.min(n, 50));
    return runGit(['log', `-${limit}`, '--oneline', '--decorate']);
  }
}
