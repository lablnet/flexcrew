import { z } from 'zod';
import { CoreTool } from '../base.js';
import { getDefaultWebSearchAdapter } from './adapters/factory.js';
import { withPrivateWebAccess } from '../../services/privacy/webAccess.js';

const webSearchSchema = z.object({
  query: z.string().describe('Search query for the web'),
  max_results: z.number().optional().describe('Maximum results to return, defaults to 8')
});

export class WebSearchTool extends CoreTool<typeof webSearchSchema> {
  name = 'web_search';
  description = 'Perform a web search to fetch external answers, current documentation, or latest release news.';
  schema = webSearchSchema;

  async _call({ query, max_results = 8 }: z.infer<typeof webSearchSchema>): Promise<string> {
    return withPrivateWebAccess('Web search', async () => {
      try {
        const adapter = getDefaultWebSearchAdapter();
        const results = await adapter.search(query, max_results);
        if (results.length === 0) {
          return `No web results found for query: '${query}'`;
        }

        const formatted = results
          .map((r, i) => `${i + 1}. [${r.title}](${r.url})\n   ${r.snippet}`)
          .join('\n\n');
        return `Web Search Results for '${query}':\n\n${formatted}`;
      } catch (e: any) {
        return `Web search failed: ${e.message || e}`;
      }
    });
  }
}
