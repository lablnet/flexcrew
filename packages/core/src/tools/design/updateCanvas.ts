import { z } from 'zod';
import { CoreTool } from '../base.js';
import { DesignCanvasStore } from '../../services/design/designCanvasStore.js';
import { UPDATE_DESIGN_CANVAS_TOOL_DESCRIPTION } from '../../prompts/tools/design/updateCanvas.js';
import type { DesignElement } from '../../types/design.js';

const elementSchema = z.object({
  id: z.string().describe('Unique element id (reuse to update existing)'),
  type: z.enum([
    'frame', 'group', 'rectangle', 'ellipse', 'text', 'image', 'button', 'card', 'navbar', 'input', 'icon', 'line', 'divider',
  ]),
  name: z.string().optional(),
  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number(),
  rotation: z.number().optional(),
  opacity: z.number().optional(),
  fill: z.string().optional(),
  stroke: z.string().optional(),
  strokeWidth: z.number().optional(),
  borderRadius: z.number().optional(),
  text: z.string().optional(),
  fontSize: z.number().optional(),
  fontWeight: z.union([z.number(), z.string()]).optional(),
  fontFamily: z.string().optional(),
  color: z.string().optional(),
  textAlign: z.enum(['left', 'center', 'right']).optional(),
  imageSrc: z.string().optional(),
  shadow: z.string().optional(),
  padding: z.number().optional(),
  zIndex: z.number().optional(),
  parentId: z.string().optional().describe('Parent frame/group id — positions element relative to parent top-left'),
  clipContent: z.boolean().optional().describe('Frame only: clip children to frame bounds (default true)'),
  visible: z.boolean().optional(),
  locked: z.boolean().optional(),
});

const schema = z.object({
  artboard_id: z.string().optional().describe('Target artboard id; defaults to first artboard'),
  artboard_name: z.string().optional().describe('Rename the target artboard'),
  artboard_width: z.number().optional(),
  artboard_height: z.number().optional(),
  artboard_background: z.string().optional(),
  add_artboard: z.object({
    id: z.string(),
    name: z.string(),
    width: z.number().default(1440),
    height: z.number().default(900),
    background: z.string().default('#0f0f12'),
  }).optional().describe('Add a new artboard'),
  elements: z.array(elementSchema).default([]).describe('Elements to add or update'),
  remove_element_ids: z.array(z.string()).default([]).describe('Element ids to remove'),
  document_name: z.string().optional().describe('Rename the design document'),
});

export class UpdateDesignCanvasTool extends CoreTool<typeof schema> {
  name = 'update_design_canvas';
  description = UPDATE_DESIGN_CANVAS_TOOL_DESCRIPTION;
  schema = schema;

  async _call(args: z.infer<typeof schema>): Promise<string> {
    let doc = DesignCanvasStore.load();

    if (args.document_name) {
      doc = { ...doc, name: args.document_name };
    }

    if (args.add_artboard) {
      doc = {
        ...doc,
        artboards: [
          ...doc.artboards,
          { ...args.add_artboard, elements: [] },
        ],
      };
    }

    const artboard = DesignCanvasStore.getArtboard(doc, args.artboard_id);
    const updatedArtboards = doc.artboards.map((a) => {
      if (a.id !== artboard.id) return a;
      return {
        ...a,
        name: args.artboard_name ?? a.name,
        width: args.artboard_width ?? a.width,
        height: args.artboard_height ?? a.height,
        background: args.artboard_background ?? a.background,
      };
    });

    doc = { ...doc, artboards: updatedArtboards };
    doc = DesignCanvasStore.upsertElements(doc, artboard.id, args.elements as DesignElement[], args.remove_element_ids);
    DesignCanvasStore.save(doc);

    const ab = DesignCanvasStore.getArtboard(doc, artboard.id);
    return `[OK] Canvas updated — "${doc.name}" / artboard "${ab.name}" now has ${ab.elements.length} element(s).`;
  }
}