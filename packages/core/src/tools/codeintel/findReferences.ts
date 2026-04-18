import { z } from 'zod';
import { CoreTool } from '../base.js';
import { searchSymbol } from '../../utils/codeIntel.js';

const findReferencesSchema = z.object({
  symbol: z.string().describe('Symbol name to find references for'),
  glob: z.string().optional().describe('Optional glob filter, defaults to *'),
  max_results: z.number().optional().describe('Maximum results, defaults to 80'),
});

export class FindReferencesTool extends CoreTool<typeof findReferencesSchema> {
  name = 'find_references';
  description =
    'Find references to a symbol across the codebase using ripgrep/grep word-boundary search.';
  schema = findReferencesSchema;

  async _call({
    symbol,
    glob = '*',
    max_results = 80,
  }: z.infer<typeof findReferencesSchema>): Promise<string> {
    const results = await searchSymbol(this.workspace.root, symbol, glob, max_results);
    if (results.length === 0) {
      return `No references found for symbol "${symbol}".`;
    }
    return [
      `Found ${results.length} reference(s) for "${symbol}":`,
      ...results.map((r) => `${r.path}:${r.line}: ${r.content.trim()}`),
    ].join('\n');
  }
}