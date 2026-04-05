import { z } from 'zod';
import { minimatch } from 'minimatch';
import { CoreTool } from '../base.js';

const globFindSchema = z.object({
  pattern: z.string().describe('Glob pattern to search for'),
  max_results: z.number().optional().describe('Maximum results, defaults to 50')
});

export class GlobFindTool extends CoreTool<typeof globFindSchema> {
  name = 'glob_find';
  description = 'Find files matching a glob pattern (e.g. \'**/*.py\', \'*.tsx\', \'src/**/*.ts\').';
  schema = globFindSchema;

  async _call({ pattern, max_results = 50 }: z.infer<typeof globFindSchema>): Promise<string> {
    const ws = this.workspace;
    const files = ws.listFiles();
    
    const results: string[] = [];
    for (const f of files) {
      if (minimatch(f, pattern, { dot: true, matchBase: true })) {
        results.push(f);
        if (results.length >= max_results) {
          break;
        }
      }
    }

    if (results.length === 0) {
      return `No files for glob: ${pattern}`;
    }
    return results.join('\n');
  }
}
