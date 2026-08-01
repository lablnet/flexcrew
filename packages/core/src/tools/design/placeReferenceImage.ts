import { remoteUnavailable } from '../remoteUnavailable.js';
import { z } from 'zod';
import * as fs from 'fs';
import * as path from 'path';
import { CoreTool } from '../base.js';
import { DesignCanvasStore } from '../../services/design/designCanvasStore.js';
import { readAttachmentBase64 } from '../../services/attachment/attachmentStore.js';
import { PLACE_REFERENCE_IMAGE_TOOL_DESCRIPTION } from '../../prompts/tools/design/placeReferenceImage.js';
import type { DesignElement } from '../../types/design.js';

const schema = z.object({
  image_path: z.string().describe('Absolute or workspace-relative path to the reference image'),
  artboard_id: z.string().optional(),
  x: z.number().default(0),
  y: z.number().default(0),
  width: z.number().optional(),
  height: z.number().optional(),
  name: z.string().default('Reference'),
  opacity: z.number().default(0.85),
});

export class PlaceReferenceImageTool extends CoreTool<typeof schema> {
  name = 'place_reference_image';
  description = PLACE_REFERENCE_IMAGE_TOOL_DESCRIPTION;
  schema = schema;

  async _call(args: z.infer<typeof schema>): Promise<string> {
    if (this.workspace.remote) return remoteUnavailable(this.name, 'a local project');
    const resolved = path.isAbsolute(args.image_path)
      ? args.image_path
      : path.join(this.workspace.root, args.image_path);

    if (!fs.existsSync(resolved)) {
      return `[Error] Image not found: ${args.image_path}`;
    }

    const doc = DesignCanvasStore.load();
    const artboard = DesignCanvasStore.getArtboard(doc, args.artboard_id);
    const w = args.width ?? Math.min(artboard.width * 0.5, 600);
    const h = args.height ?? Math.round(w * 0.625);

    const ext = path.extname(resolved).toLowerCase();
    const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : ext === '.gif' ? 'image/gif' : 'image/jpeg';
    const b64 = readAttachmentBase64(resolved);
    const imageSrc = b64 ? `data:${mime};base64,${b64}` : `file://${resolved}`;

    const element: DesignElement = {
      id: `ref-${Date.now()}`,
      type: 'image',
      name: args.name,
      x: args.x,
      y: args.y,
      width: w,
      height: h,
      imageSrc,
      opacity: args.opacity,
      zIndex: 0,
    };

    const updated = DesignCanvasStore.upsertElements(doc, artboard.id, [element], []);
    DesignCanvasStore.save(updated);
    return `[OK] Placed reference image "${args.name}" at (${args.x}, ${args.y}) on artboard "${artboard.name}".`;
  }
}