import { z } from 'zod';
import * as path from 'path';
import { CoreTool } from '../base.js';
import { DesignCanvasStore } from '../../services/design/designCanvasStore.js';
import { writeDesignExport } from '../../services/design/designExport.js';
import { EXPORT_DESIGN_TOOL_DESCRIPTION } from '../../prompts/tools/design/exportDesign.js';

const schema = z.object({
  format: z.enum(['fig', 'xd', 'svg', 'html']).describe('Export format: fig (Figma), xd (Adobe XD), svg, or html (self-contained interactive prototype with flows, hover states and animations)'),
  filename: z.string().optional().describe('Output basename without extension'),
});

export class ExportDesignTool extends CoreTool<typeof schema> {
  name = 'export_design';
  description = EXPORT_DESIGN_TOOL_DESCRIPTION;
  schema = schema;

  async _call({ format, filename }: z.infer<typeof schema>): Promise<string> {
    const doc = DesignCanvasStore.load();
    const outputsDir = path.join(this.workspace.root, 'outputs');
    const outPath = await writeDesignExport(doc, format, outputsDir, filename ?? doc.name);
    // Workspace paths are shown with forward slashes on every system, like everywhere else the agent reads them.
    const rel = path.relative(this.workspace.root, outPath).split(path.sep).join('/');
    return `[OK] Exported ${format.toUpperCase()} design to ${rel}`;
  }
}