import { z } from 'zod';
import { CoreTool } from '../base.js';
import { runGit } from './runGit.js';

const gitDiffStagedSchema = z.object({});

export class GitDiffStagedTool extends CoreTool<typeof gitDiffStagedSchema> {
  name = 'git_diff_staged';
  description = 'Show staged changes.';
  schema = gitDiffStagedSchema;

  async _call(): Promise<string> {
    return runGit(['diff', '--cached']);
  }
}
