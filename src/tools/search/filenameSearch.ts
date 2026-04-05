import { z } from 'zod';
import { CoreTool } from '../base.js';
import { FilenameSearchAdapter } from './adapters/filename.js';

const filenameAdapter = new FilenameSearchAdapter();

const filenameSearchSchema = z.object({
  query: z.string().describe('Name fragment of the file'),
  max_results: z.number().optional().describe('Maximum results, defaults to 30')
});

export class FilenameSearchTool extends CoreTool<typeof filenameSearchSchema> {
  name = 'filename_search';
  description = 'Search for files by name or path fragment.';
  schema = filenameSearchSchema;

  async _call({ query, max_results = 30 }: z.infer<typeof filenameSearchSchema>): Promise<string> {
    const ws = this.workspace;
    const results = await filenameAdapter.search(query, ws.root, '*', max_results, false);
    if (results.length === 0) {
      return `No files matching name search: '${query}'`;
    }
    return results.map(r => r.path).join('\n');
  }
}
