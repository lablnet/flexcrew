import { isProtectedSkillPath } from '../../services/skills/SkillProtection.js';
import { z } from 'zod';
import { CoreTool } from '../base.js';
import { getBestSearchAdapter } from './adapters/grep.js';

const textSearchSchema = z.object({
  query: z.string().describe('Search query text'),
  glob: z.string().optional().describe('Optional glob pattern to filter files, defaults to \'*\''),
  max_results: z.number().optional().describe('Maximum number of results to return, defaults to 50')
});

export class TextSearchTool extends CoreTool<typeof textSearchSchema> {
  name = 'text_search';
  description = 'Search file contents using the best available engine (ripgrep if installed, else NodeJS). This is the primary search tool for finding code, strings, comments, etc.';
  schema = textSearchSchema;

  async _call({ query, glob = '*', max_results = 50 }: z.infer<typeof textSearchSchema>): Promise<string> {
    const ws = this.workspace;
    if (ws.remote) {
      // On a remote machine the workspace searches in one command over ssh.
      const hits = ws.search(query, glob, max_results);
      return hits.length ? hits.join('\n') : `No matches for text search: '${query}'`;
    }
    const textAdapter = await getBestSearchAdapter();
    let results;
    try {
      results = await textAdapter.search(query, ws.root, glob, max_results, false);
    } catch (error) {
      return `[ERROR] Text search failed: ${String(error)}`;
    }

    if (results.length === 0) {
      return `No matches for text search: '${query}'`;
    }

    return results
      .filter(result => !isProtectedSkillPath(ws.resolve(result.path)))
      .map(r => `${r.path}:${r.line}: ${r.content}`)
      .join('\n');
  }
}
