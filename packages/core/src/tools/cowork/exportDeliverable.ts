/**
 * Cowork tool: copy a finished deliverable into the project outputs/ folder.
 */
import { z } from 'zod';
import * as fs from 'fs';
import * as path from 'path';
import { CoreTool } from '../base.js';
import { EXPORT_DELIVERABLE_TOOL_DESCRIPTION } from '../../prompts/tools/cowork/exportDeliverable.js';
import { resolveCoworkOutputPath } from './coworkPaths.js';
import { requestApproval } from '../../services/agent/approval.js';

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
    const src = ws.resolve(source_path);
    if (!ws.isInScope(src) || ws.isIgnored(src)) return '[ERROR] Source is private or outside the workspace.';
    if (!fs.existsSync(src)) return `[ERROR] Source not found: ${source_path}`;

    const destName = destination ?? path.basename(source_path);
    const resolved = resolveCoworkOutputPath(ws, destName);
    if (!resolved.ok) return resolved.error;
    const dest = resolved.outPath;

    const [approved, reason] = await requestApproval('file_write', `Export deliverable to outputs/${destName}`, [dest]);
    if (!approved) return `[DENIED] ${reason}`;
    fs.copyFileSync(src, dest);

    return `[OK] Exported to outputs/${destName}`;
  }
}