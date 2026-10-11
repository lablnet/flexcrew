import { z } from 'zod';
import { CoreTool } from '../base.js';
import { codeIndexEnabled, codeIndexFor, codeIndexStatusFor, referencesForAgent } from '../../services/codeIndex/runtime.js';

const schema = z.object({
  action: z.enum(['status', 'outline', 'source', 'context', 'imports', 'importers', 'references']),
  path: z.string().max(4096).optional().describe('Relative file path for outline, imports and importers'),
  name: z.string().max(200).optional().describe('A plain name to find uses of, for references when you have no symbol_id'),
  max_results: z.number().int().min(1).max(100).optional().describe('Most uses returned by references, default 30'),
  symbol_id: z.string().max(8192).optional().describe('Exact id from symbol_search or outline'),
  max_chars: z.number().int().min(100).max(100000).default(24000),
  max_tokens: z.number().int().min(256).max(20000).default(3000).describe('Context bundle token budget, counted with cl100k_base'),
});

export class CodeIndexTool extends CoreTool<typeof schema> {
  name = 'code_index';
  description = 'Read local code index status, file outlines, exact symbol source, or token-budgeted context with supporting types and imports. imports lists what a file imports (project files, and the rest as written); importers lists the project files that import a file; references lists lines that use a symbol (symbol_id) or a name, grouped by file, starting with its own file and the files that import it; matches are whole words on non-comment lines and are not scope-aware, and `via` says how each file relates to the definition (same-file, imports-definition, same-name); totalSites appears when more lines match than are listed and more when more files use the name than were read. References and inferred imports are lexical, not resolved by scope or type: read the via and kind fields. Use symbol_search to find ids. Structural-parser results are declaration hints, not compiler analysis. When disabled or unavailable use text_search and read_file; never infer absence from an incomplete index.';
  schema = schema;

  async _call(input: z.infer<typeof schema>): Promise<string> {
    if (input.action === 'status') return JSON.stringify(codeIndexStatusFor(this.workspace));
    if (!codeIndexEnabled(this.workspace)) return 'Code indexing is disabled. Use text_search and read_file.';
    const service = codeIndexFor(this.workspace);
    try {
      if (input.action === 'outline') {
        if (!input.path) return 'Specify path.';
        const symbols = await service.outline(input.path);
        // Only what a reader needs: the offsets and the file are implied by the id and the path asked for.
        return JSON.stringify({ symbols: symbols.slice(0, 100).map(symbol => ({ id: symbol.id, name: symbol.qualifiedName, kind: symbol.category, line: symbol.line, endLine: symbol.endLine, signature: symbol.signature })), truncated: symbols.length > 100 });
      }
      if (input.action === 'imports' || input.action === 'importers') {
        if (!input.path) return 'Specify path.';
        if (input.action === 'imports') {
          const { path, resolved, external } = await service.imports(input.path);
          return JSON.stringify({ path, resolved: resolved.slice(0, 100), external: external.slice(0, 100), truncated: resolved.length > 100 || external.length > 100 });
        }
        const { path, importers } = await service.importers(input.path);
        return JSON.stringify({ path, total: importers.length, importers: importers.slice(0, 100) });
      }
      if (input.action === 'references') {
        if (!input.symbol_id && !input.name) return 'Specify symbol_id or name.';
        return JSON.stringify(referencesForAgent(await service.references({ id: input.symbol_id, name: input.name }, { limit: input.max_results })));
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
