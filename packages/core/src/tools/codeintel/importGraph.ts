import { z } from 'zod';
import { CoreTool } from '../base.js';
import { findImportReferences } from '../../utils/codeIntel.js';

const importGraphSchema = z.object({
  module: z.string().describe('Module or file path to find importers of (e.g. src/utils/foo or @/components/Button)'),
  max_results: z.number().optional().describe('Maximum results, defaults to 80'),
});

export class ImportGraphTool extends CoreTool<typeof importGraphSchema> {
  name = 'import_graph';
  description =
    'Find files that import a given module or path (import/require statements).';
  schema = importGraphSchema;

  async _call({
    module,
    max_results = 80,
  }: z.infer<typeof importGraphSchema>): Promise<string> {
    const results = await findImportReferences(this.workspace.root, module, max_results);
    if (results.length === 0) {
      return `No importers found for module "${module}".`;
    }
    return [
      `Files importing "${module}" (${results.length}):`,
      ...results.map((r) => `${r.path}:${r.line}: ${r.content.trim()}`),
    ].join('\n');
  }
}