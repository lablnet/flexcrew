import * as path from 'path';
import { z } from 'zod';
import { CoreTool } from '../base.js';
import { DiagramStore } from '../../services/diagram/diagramStore.js';
import { writeDiagramExport } from '../../services/diagram/diagramExport.js';
import { validateMermaidSource } from '../../services/diagram/mermaidValidator.js';
import { EXPORT_DIAGRAM_TOOL_DESCRIPTION } from '../../prompts/tools/diagram/exportDiagram.js';

const schema = z.object({
  format: z.enum(['svg', 'png', 'pdf', 'mmd']).describe('Export format: svg, png, pdf, or mmd'),
  page_id: z.string().optional().describe('Page id to export; defaults to active page'),
  filename: z.string().optional().describe('Output basename without extension'),
  background: z.string().optional().describe('Optional CSS background color (e.g. #ffffff, transparent)'),
  scale: z.number().min(1).max(4).optional().describe('PNG scale factor (default 2)'),
});

export class ExportDiagramTool extends CoreTool<typeof schema> {
  name = 'export_diagram';
  description = EXPORT_DIAGRAM_TOOL_DESCRIPTION;
  schema = schema;

  async _call({ format, page_id, filename, background, scale }: z.infer<typeof schema>): Promise<string> {
    const doc = DiagramStore.load();
    if (page_id && !doc.pages.some((p) => p.id === page_id)) {
      return `[Error] Diagram page not found: ${page_id}`;
    }

    const page = DiagramStore.getPage(doc, page_id);
    if (!page.source.trim()) {
      return `[Error] Diagram page "${page.name}" is empty. Update the diagram before exporting.`;
    }

    const errors = validateMermaidSource(page.source).filter((i) => i.severity === 'error');
    if (errors.length > 0) {
      return `[Error] Cannot export "${page.name}" while syntax errors exist:\n${errors.map((e) => `- line ${e.line ?? '?'}: ${e.message}`).join('\n')}`;
    }

    try {
      const outputsDir = path.join(this.workspace.root, 'outputs');
      const outPath = await writeDiagramExport(doc, format, outputsDir, {
        pageId: page.id,
        basename: filename,
        background,
        scale,
      });
      // Workspace paths are shown with forward slashes on every system, like everywhere else the agent reads them.
      const rel = path.relative(this.workspace.root, outPath).split(path.sep).join('/');
      return `[OK] Exported ${format.toUpperCase()} diagram ("${page.name}") to ${rel}`;
    } catch (error) {
      return `[Error] ${(error as Error).message}`;
    }
  }
}
