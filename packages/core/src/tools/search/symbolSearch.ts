import { isProtectedSkillPath } from '../../services/skills/SkillProtection.js';
import { z } from 'zod';
import { CoreTool } from '../base.js';
import { SymbolSearchAdapter } from './adapters/filename.js';
import { codeIndexEnabled, codeIndexFor } from '../../services/codeIndex/runtime.js';

const symbolAdapter = new SymbolSearchAdapter();

const symbolSearchSchema = z.object({
  query: z.string().describe('Symbol name or fragment to find'),
  max_results: z.number().int().min(1).max(100).optional().describe('Maximum results, defaults to 30')
});

export class SymbolSearchTool extends CoreTool<typeof symbolSearchSchema> {
  name = 'symbol_search';
  description = 'Find symbol definitions. With local indexing enabled, supported languages return ids for exact code_index retrieval. Results labeled structural use conservative declaration extraction, not compiler analysis. Otherwise uses regex search. Use text_search for strings/configuration and unsupported syntax.';
  schema = symbolSearchSchema;

  async _call({ query, max_results = 30 }: z.infer<typeof symbolSearchSchema>): Promise<string> {
    const ws = this.workspace;
    if (codeIndexEnabled(ws)) {
      try {
        const indexed = await codeIndexFor(ws).search(query, max_results);
        if (indexed.length) return JSON.stringify({ engine: 'index', symbols: indexed.map(symbol => ({ id: symbol.id, name: symbol.qualifiedName, location: `${symbol.path}:${symbol.line}`, signature: symbol.signature, parser: symbol.parser })) });
      } catch { /* Index failure must not prevent ordinary code exploration. */ }
    }
    const results = await symbolAdapter.search(query, ws.root, '*', max_results, false, ws);
    if (results.length === 0) {
      return `No symbols found for '${query}'`;
    }
    return results.filter(result => !isProtectedSkillPath(ws.resolve(result.path))).map(r => `${r.path}:${r.line}: ${r.content}`).join('\n');
  }
}
