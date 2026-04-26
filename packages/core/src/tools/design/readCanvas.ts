import { z } from 'zod';
import { CoreTool } from '../base.js';
import { DesignCanvasStore } from '../../services/design/designCanvasStore.js';
import { READ_DESIGN_CANVAS_TOOL_DESCRIPTION } from '../../prompts/tools/design/readCanvas.js';

const schema = z.object({
  artboard_id: z.string().optional().describe('Specific artboard to read; omit for full document'),
});

export class ReadDesignCanvasTool extends CoreTool<typeof schema> {
  name = 'read_design_canvas';
  description = READ_DESIGN_CANVAS_TOOL_DESCRIPTION;
  schema = schema;

  async _call({ artboard_id }: z.infer<typeof schema>): Promise<string> {
    const doc = DesignCanvasStore.load();
    if (artboard_id) {
      const ab = doc.artboards.find((a) => a.id === artboard_id);
      if (!ab) return `[Error] Artboard not found: ${artboard_id}`;
      return JSON.stringify({ name: doc.name, artboard: ab }, null, 2);
    }
    return JSON.stringify(doc, null, 2);
  }
}