import { z } from 'zod';
import { CoreTool } from '../base.js';
import { DiagramStore } from '../../services/diagram/diagramStore.js';
import { formatDiagramIssues, validateMermaidSource } from '../../services/diagram/mermaidValidator.js';
import { UPDATE_DIAGRAM_TOOL_DESCRIPTION } from '../../prompts/tools/diagram/updateDiagram.js';

const themeEnum = z.enum(['dark', 'default', 'neutral', 'forest', 'base']);
const lookEnum = z.enum(['classic', 'handDrawn']);
const directionEnum = z.enum(['TD', 'TB', 'LR', 'RL', 'BT']);

const schema = z.object({
  page_id: z.string().optional().describe('Target page id to update; defaults to active page'),
  page_name: z.string().optional().describe('Rename the target diagram page'),
  document_name: z.string().optional().describe('Rename the diagram workbook'),
  active_page_id: z.string().optional().describe('Switch the active visible page tab'),
  source: z.string().optional().describe('Full raw Mermaid source (without ```mermaid fences)'),
  search_replace: z
    .array(
      z.object({
        search: z.string().describe('Exact existing Mermaid snippet to replace'),
        replace: z.string().describe('Replacement Mermaid snippet'),
      }),
    )
    .optional()
    .describe('Surgical search/replace patches on the current page source (used when source is omitted)'),
  theme: themeEnum.optional().describe('Mermaid theme preset'),
  look: lookEnum.optional().describe('Rendering style: classic or handDrawn'),
  direction: directionEnum.optional().describe('Flowchart layout direction (TD, TB, LR, RL, BT)'),
  notes: z.string().optional().describe('Architecture notes or legend accompanying this page'),
  add_page: z
    .object({
      id: z.string().optional(),
      name: z.string(),
      source: z.string().optional(),
      theme: themeEnum.optional(),
      look: lookEnum.optional(),
      direction: directionEnum.optional(),
      notes: z.string().optional(),
    })
    .optional()
    .describe('Add a new diagram page tab and switch to it'),
  remove_page_ids: z.array(z.string()).optional().describe('Remove one or more page ids'),
  summary: z.string().optional().describe('Short summary recorded in revision history'),
});

export class UpdateDiagramTool extends CoreTool<typeof schema> {
  name = 'update_diagram';
  description = UPDATE_DIAGRAM_TOOL_DESCRIPTION;
  schema = schema;

  async _call(args: z.infer<typeof schema>): Promise<string> {
    let doc = DiagramStore.load();
    if (args.page_id && !args.add_page && !doc.pages.some((p) => p.id === args.page_id)) {
      return `[Error] Diagram page not found: ${args.page_id}`;
    }

    try {
      doc = DiagramStore.applyPatch(doc, {
        documentName: args.document_name,
        activePageId: args.active_page_id,
        pageId: args.page_id,
        pageName: args.page_name,
        source: args.source,
        searchReplace: args.search_replace,
        theme: args.theme,
        look: args.look,
        direction: args.direction,
        notes: args.notes,
        addPage: args.add_page,
        removePageIds: args.remove_page_ids,
        author: 'agent',
        summary: args.summary,
      });
    } catch (error) {
      return `[Error] ${(error as Error).message}`;
    }

    DiagramStore.save(doc);
    const active = DiagramStore.getPage(doc, args.add_page ? doc.activePageId : args.page_id);
    const issues = active.source.trim() ? validateMermaidSource(active.source) : [];
    const validationSummary = active.source.trim()
      ? formatDiagramIssues(issues)
      : 'Page currently has empty source.';

    return [
      `[OK] Diagram updated — "${doc.name}" / page "${active.name}" (${active.id}, type: ${active.diagramType}, revisions: ${active.revisions.length}).`,
      validationSummary,
    ].join('\n');
  }
}
