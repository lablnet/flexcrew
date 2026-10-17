import { z } from 'zod';
import { CoreTool } from '../base.js';
import { runGit, validateGitArg } from './runGit.js';

const gitShowSchema = z.object({
  ref: z.string().describe('Commit ref, tag, or branch (e.g. HEAD, abc123, main)'),
  path: z.string().optional().describe('Optional file path to show at that ref'),
});

export class GitShowTool extends CoreTool<typeof gitShowSchema> {
  name = 'git_show';
  description = 'Show a commit summary or file contents at a specific git ref.';
  schema = gitShowSchema;

  async _call({ ref, path: filePath }: z.infer<typeof gitShowSchema>): Promise<string> {
    const refErr = validateGitArg(ref, 'ref');
    if (refErr) return refErr;
    if (filePath && filePath.includes('\0')) return '[DENIED] Invalid path: must not contain NUL bytes.';
    const args = filePath ? ['show', `${ref}:${filePath}`] : ['show', '--stat', '--patch', ref, '--'];
    return runGit(args, 30_000, this.workspace);
  }
}