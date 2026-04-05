import { z } from 'zod';
import { CoreTool } from '../base.js';

const grepSchema = z.object({
  query: z.string().describe('Search query string'),
  glob: z.string().optional().describe("Optional glob pattern to filter files, defaults to '*'")
});

export class GrepTool extends CoreTool<typeof grepSchema> {
  name = 'grep';
  description = 'Search file contents across the project for a string (case-insensitive). Returns matching lines with file:line: content.';
  schema = grepSchema;

  async _call({ query, glob = '*' }: z.infer<typeof grepSchema>): Promise<string> {
    const matches = this.workspace.search(query, glob);
    if (matches.length === 0) {
      return `No matches for '${query}'`;
    }
    return matches.slice(0, 100).join('\n');
  }
}
