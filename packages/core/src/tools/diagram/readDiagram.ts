import { z } from 'zod';
import { CoreTool } from '../base.js';
import { DiagramStore } from '../../services/diagram/diagramStore.js';
import { formatDiagramIssues, validateMermaidSource } from '../../services/diagram/mermaidValidator.js';
import { READ_DIAGRAM_TOOL_DESCRIPTION } from '../../prompts/tools/diagram/readDiagram.js';

const schema = z.object({
  page_id: z.string().optional().describe('Specific diagram page id to inspect; omit for active page + workbook overview'),
});

export class ReadDiagramTool extends CoreTool<typeof schema> {
  name = 'read_diagram';
  description = READ_DIAGRAM_TOOL_DESCRIPTION;
  schema = schema;

  async _call({ page_id }: z.infer<typeof schema>): Promise<string> {
    const doc = DiagramStore.load();
    if (page_id && !doc.pages.some((p) => p.id === page_id)) {
      return `[Error] Diagram page not found: ${page_id}. Available pages: ${doc.pages.map((p) => `${p.id} (${p.name})`).join(', ')}`;
    }
    const target = DiagramStore.getPage(doc, page_id);
    const validation = target.source.trim()
      ? formatDiagramIssues(validateMermaidSource(target.source))
      : 'Empty diagram page (no Mermaid source yet).';

    return JSON.stringify(
      {
        documentName: doc.name,
        activePageId: doc.activePageId,
        updatedAt: doc.updatedAt,
        pagesSummary: doc.pages.map((p) => ({
          id: p.id,
          name: p.name,
          diagramType: p.diagramType,
          theme: p.theme,
          look: p.look,
          direction: p.direction,
          revisionCount: p.revisions.length,
          hasSource: p.source.trim().length > 0,
        })),
        targetPage: {
          id: target.id,
          name: target.name,
          diagramType: target.diagramType,
          theme: target.theme,
          look: target.look,
          direction: target.direction,
          notes: target.notes,
          revisionCount: target.revisions.length,
          source: target.source,
          validation,
        },
      },
      null,
      2,
    );
  }
}
