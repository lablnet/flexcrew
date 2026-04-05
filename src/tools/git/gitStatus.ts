import { z } from 'zod';
import { CoreTool } from '../base.js';
import { runGit } from './runGit.js';

const gitStatusSchema = z.object({});

export class GitStatusTool extends CoreTool<typeof gitStatusSchema> {
  name = 'git_status';
  description = 'Show `git status` for the current project.';
  schema = gitStatusSchema;

  async _call(): Promise<string> {
    return runGit(['status', '--short', '--branch']);
  }
}
