/**
 * Cowork tool: copy a finished deliverable into the project outputs/ folder.
 */
import { z } from 'zod';
import * as fs from 'fs';
import * as path from 'path';
import { CoreTool } from '../base.js';
import { EXPORT_DELIVERABLE_TOOL_DESCRIPTION } from '../../prompts/tools/cowork/exportDeliverable.js';

const schema = z.object({
  source_path: z.string().describe('Workspace-relative path of the deliverable'),
  destination: z
    .string()
    .optional()
    .describe('Optional destination filename in outputs/ (defaults to source basename)'),
});

/**
 * Copies a workspace file into outputs/ for easy user access.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export class ExportDeliverableTool extends CoreTool<typeof schema> {
  name = 'export_deliverable';
  description = EXPORT_DELIVERABLE_TOOL_DESCRIPTION;
  schema = schema;

  async _call({ source_path, destination }: z.infer<typeof schema>): Promise<string> {
    const ws = this.workspace;
    const src = path.join(ws.root, source_path);
    if (ws.isIgnored(src)) return '[ERROR] Source is private or outside the workspace.';
    if (!fs.existsSync(src)) return `[ERROR] Source not found: ${source_path}`;

    const outputsDir = path.join(ws.root, 'outputs');
    if (!fs.existsSync(outputsDir)) fs.mkdirSync(outputsDir, { recursive: true });

    const destName = destination ?? path.basename(source_path);
    const dest = path.join(outputsDir, destName);
    fs.copyFileSync(src, dest);

    return `[OK] Exported to outputs/${destName}`;
  }
}