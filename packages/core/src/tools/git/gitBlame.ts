import { z } from 'zod';
import { CoreTool } from '../base.js';
import { runGit } from './runGit.js';

const gitBlameSchema = z.object({
  path: z.string().describe('File path to blame'),
  start_line: z.number().optional().describe('1-indexed start line'),
  end_line: z.number().optional().describe('1-indexed end line'),
});

export class GitBlameTool extends CoreTool<typeof gitBlameSchema> {
  name = 'git_blame';
  description = 'Show git blame for a file, optionally limited to a line range.';
  schema = gitBlameSchema;

  async _call({
    path: filePath,
    start_line,
    end_line,
  }: z.infer<typeof gitBlameSchema>): Promise<string> {
    const args = ['blame', '--line-porcelain'];
    if (start_line !== undefined && end_line !== undefined) {
      args.push(`-L${start_line},${end_line}`);
    }
    args.push('--', filePath);
    return runGit(args, 30_000);
  }
}