import { z } from 'zod';
import { CoreTool } from '../base.js';
import { codeIndexEnabled, codeIndexFor } from '../../services/codeIndex/runtime.js';

const schema = z.object({
  action: z.enum(['status', 'outline', 'source', 'context']),
  path: z.string().max(4096).optional().describe('Relative file path for outline'),
  symbol_id: z.string().max(8192).optional().describe('Exact id from symbol_search or outline'),
  max_chars: z.number().int().min(100).max(100000).default(24000),
  max_tokens: z.number().int().min(256).max(20000).default(3000).describe('Context bundle token budget, counted with cl100k_base'),
});

export class CodeIndexTool extends CoreTool<typeof schema> {
  name = 'code_index';
  description = 'Read local code index status, file outlines, exact symbol source, or token-budgeted context with supporting types and imports. Use symbol_search to find ids. Structural-parser results are declaration hints, not compiler analysis. When disabled or unavailable use text_search and read_file; never infer absence from an incomplete index.';
  schema = schema;

  async _call(input: z.infer<typeof schema>): Promise<string> {
    const service = codeIndexFor(this.workspace);
    if (input.action === 'status') return JSON.stringify(service.status());
    if (!codeIndexEnabled(this.workspace)) return 'Code indexing is disabled. Use text_search and read_file.';
    try {
      if (input.action === 'outline') {
        if (!input.path) return 'Specify path.';
        const symbols = await service.outline(input.path);
        // Only what a reader needs: the offsets and the file are implied by the id and the path asked for.
        return JSON.stringify({ symbols: symbols.slice(0, 100).map(symbol => ({ id: symbol.id, name: symbol.qualifiedName, kind: symbol.category, line: symbol.line, endLine: symbol.endLine, signature: symbol.signature })), truncated: symbols.length > 100 });
      }
      if (!input.symbol_id) return 'Specify symbol_id.';
      if (input.action === 'context') return await service.context(input.symbol_id, input.max_tokens);
      const result = await service.source(input.symbol_id);
      return `${result.symbol.path}:${result.symbol.line}-${result.symbol.endLine} revision:${result.hash.slice(0, 16)}\n${result.source.slice(0, input.max_chars)}${result.source.length > input.max_chars ? '\n[TRUNCATED: use read_file line ranges for the rest]' : ''}`;
    } catch (error) {
      return `Index unavailable: ${error instanceof Error ? error.message : String(error)}. Use text_search and read_file.`;
    }
  }
}
