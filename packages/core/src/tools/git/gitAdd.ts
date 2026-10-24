import { z } from 'zod';
import { CoreTool } from '../base.js';
import { runGit } from './runGit.js';
import { requestApproval } from '../../services/agent/approval.js';

const gitAddSchema = z.object({
  paths: z.string().describe('Paths to add, separated by spaces or commas, or \'.\' for all')
});

export class GitAddTool extends CoreTool<typeof gitAddSchema> {
  name = 'git_add';
  description = 'Stage files for commit. paths can be space or comma separated, or \'.\' ';
  schema = gitAddSchema;

  async _call({ paths }: z.infer<typeof gitAddSchema>): Promise<string> {
    const items = paths
      .replace(/,/g, ' ')
      .split(/\s+/)
      .map(p => p.trim())
      .filter(p => p !== '');

    if (items.length === 0) {
      items.push('.');
    }
    const args = ['add', '--', ...items];
    const [approved, reason] = await requestApproval('shell', `git ${args.join(' ')}`);
    if (!approved) return `[DENIED] ${reason}`;
    return runGit(args, 15000, this.workspace);
  }
}
