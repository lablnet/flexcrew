import { isProtectedSkillPath } from '../../services/skills/SkillProtection.js';
import { z } from 'zod';
import { CoreTool } from '../base.js';
import { SymbolSearchAdapter } from './adapters/filename.js';

const symbolAdapter = new SymbolSearchAdapter();

const symbolSearchSchema = z.object({
  query: z.string().describe('Symbol name or fragment to find'),
  max_results: z.number().optional().describe('Maximum results, defaults to 30')
});

export class SymbolSearchTool extends CoreTool<typeof symbolSearchSchema> {
  name = 'symbol_search';
  description = 'Find function, class, struct, or other symbol definitions (lightweight regex based).';
  schema = symbolSearchSchema;

  async _call({ query, max_results = 30 }: z.infer<typeof symbolSearchSchema>): Promise<string> {
    const ws = this.workspace;
    const results = await symbolAdapter.search(query, ws.root, '*', max_results, false);
    if (results.length === 0) {
      return `No symbols found for '${query}'`;
    }
    return results.filter(result => !isProtectedSkillPath(ws.resolve(result.path))).map(r => `${r.path}:${r.line}: ${r.content}`).join('\n');
  }
}
