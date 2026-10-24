/**
 * Cowork tool: organize files in a directory by extension or modification date.
 */
import { z } from 'zod';
import * as fs from 'fs';
import * as path from 'path';
import { CoreTool } from '../base.js';
import { ORGANIZE_FOLDER_TOOL_DESCRIPTION } from '../../prompts/tools/cowork/organizeFolder.js';
import { resolveCoworkDirectory } from './coworkPaths.js';
import { requestApproval } from '../../services/agent/approval.js';

const schema = z.object({
  directory: z.string().describe('Relative directory to organize'),
  pattern: z
    .enum(['by_extension', 'by_date_modified'])
    .optional()
    .describe('Organization strategy'),
});

/**
 * Moves files into subfolders grouped by extension or last-modified date.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export class OrganizeFolderTool extends CoreTool<typeof schema> {
  name = 'organize_folder';
  description = ORGANIZE_FOLDER_TOOL_DESCRIPTION;
  schema = schema;

  async _call({ directory, pattern = 'by_extension' }: z.infer<typeof schema>): Promise<string> {
    const ws = this.workspace;
    const resolved = resolveCoworkDirectory(ws, directory);
    if (!resolved.ok) return resolved.error;
    const abs = resolved.absPath;
    if (!fs.existsSync(abs)) return `[ERROR] Directory not found: ${directory}`;

    const [approved, reason] = await requestApproval('path_move', `Organize folder ${directory} (${pattern})`, [abs]);
    if (!approved) return `[DENIED] ${reason}`;

    const entries = fs.readdirSync(abs, { withFileTypes: true });
    const files = entries.filter((e) => e.isFile());
    let moved = 0;

    for (const file of files) {
      const src = path.join(abs, file.name);
      let subdir: string;

      if (pattern === 'by_date_modified') {
        const mtime = fs.statSync(src).mtime;
        subdir = mtime.toISOString().slice(0, 10);
      } else {
        const ext = path.extname(file.name).slice(1) || 'no_extension';
        subdir = ext;
      }

      const destDir = path.join(abs, subdir);
      if (!fs.existsSync(destDir)) fs.mkdirSync(destDir, { recursive: true });
      const dest = path.join(destDir, file.name);
      if (src !== dest) {
        fs.renameSync(src, dest);
        moved++;
      }
    }

    return `[OK] Organized ${moved} files in ${directory} (${pattern}).`;
  }
}