import { isProtectedSkillPath } from '../../services/skills/SkillProtection.js';
import { z } from 'zod';
import { CoreTool } from '../base.js';
import { SymbolSearchAdapter } from './adapters/filename.js';
import { codeIndexEnabled, codeIndexFor } from '../../services/codeIndex/runtime.js';
import { SYMBOL_CATEGORIES } from '../../services/codeIndex/catalog/symbolKinds.js';

const symbolAdapter = new SymbolSearchAdapter();


/** A signature longer than this is cut: it is there to tell similar names apart, and `source` returns the rest. */
const SIGNATURE_CHARS = 200;
const symbolSearchSchema = z.object({
  query: z.string().describe('Symbol name or fragment to find'),
  max_results: z.number().int().min(1).max(100).optional().describe('Maximum results, defaults to 30'),
  kind: z.enum(SYMBOL_CATEGORIES).optional().describe('Only this kind of symbol (indexed search only)'),
  language: z.string().max(40).optional().describe('Only this language id, for example python or typescript (indexed search only)'),
  path_prefix: z.string().max(4096).optional().describe('Only symbols in this folder or file, relative to the project root (indexed search only)'),
  exported: z.boolean().optional().describe('Only symbols that look like part of a public surface (indexed search only)'),
});

export class SymbolSearchTool extends CoreTool<typeof symbolSearchSchema> {
  name = 'symbol_search';
  description = 'Find symbol definitions by name. With local indexing enabled the query may be written in any naming style (pauseQueue, pause_queue and "pause queue" are the same search), a part of a name is enough, and results are ranked: exact name, then names starting with it, then names containing it; definitions, exported and top-level symbols come first and tests last. kind, language, path_prefix and exported narrow an indexed search. Results carry ids for exact code_index retrieval that stay valid while the declaration keeps its name. Results labeled structural use conservative declaration extraction, not compiler analysis. Without the index this uses regex search and ignores the filters. Use text_search for strings/configuration and unsupported syntax.';
  schema = symbolSearchSchema;

  async _call({ query, max_results = 30, kind, language, path_prefix, exported }: z.infer<typeof symbolSearchSchema>): Promise<string> {
    const ws = this.workspace;
    if (codeIndexEnabled(ws)) {
      try {
        const indexed = await codeIndexFor(ws).search(query, max_results, { categories: kind ? [kind] : undefined, languages: language ? [language.toLowerCase()] : undefined, pathPrefix: path_prefix, exportedOnly: exported });
        if (indexed.length) return JSON.stringify({ engine: 'index', symbols: indexed.map(symbol => ({ id: symbol.id, name: symbol.qualifiedName, location: `${symbol.path}:${symbol.line}`, kind: symbol.category, signature: symbol.signature.slice(0, SIGNATURE_CHARS), ...(symbol.parser === 'structural' ? { parser: symbol.parser } : {}) })) });
      } catch { /* Index failure must not prevent ordinary code exploration. */ }
    }
    const results = await symbolAdapter.search(query, ws.root, '*', max_results, false, ws);
    if (results.length === 0) {
      return `No symbols found for '${query}'`;
    }
    return results.filter(result => !isProtectedSkillPath(ws.resolve(result.path))).map(r => `${r.path}:${r.line}: ${r.content}`).join('\n');
  }
}
