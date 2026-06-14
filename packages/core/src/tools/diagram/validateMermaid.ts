import { z } from 'zod';
import { CoreTool } from '../base.js';
import { DiagramStore } from '../../services/diagram/diagramStore.js';
import {
  detectDiagramType,
  formatDiagramIssues,
  validateMermaidSource,
} from '../../services/diagram/mermaidValidator.js';
import { VALIDATE_MERMAID_TOOL_DESCRIPTION } from '../../prompts/tools/diagram/validateMermaid.js';

const schema = z.object({
  page_id: z.string().optional().describe('Page id to validate; defaults to active page'),
  source: z.string().optional().describe('Optional raw Mermaid source to validate instead of the stored page'),
});

export class ValidateMermaidTool extends CoreTool<typeof schema> {
  name = 'validate_mermaid';
  description = VALIDATE_MERMAID_TOOL_DESCRIPTION;
  schema = schema;

  async _call({ page_id, source }: z.infer<typeof schema>): Promise<string> {
    let targetSource = source;
    let label = 'provided source';

    if (targetSource === undefined) {
      const doc = DiagramStore.load();
      if (page_id && !doc.pages.some((p) => p.id === page_id)) {
        return `[Error] Diagram page not found: ${page_id}`;
      }
      const page = DiagramStore.getPage(doc, page_id);
      targetSource = page.source;
      label = `page "${page.name}" (${page.id})`;
    }

    const type = detectDiagramType(targetSource);
    const issues = validateMermaidSource(targetSource);
    return `Validated ${label} (detected type: ${type}):\n${formatDiagramIssues(issues)}`;
  }
}
