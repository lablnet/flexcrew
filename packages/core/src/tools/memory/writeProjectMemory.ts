import { z } from 'zod';
import * as fs from 'fs';
import * as path from 'path';
import { CoreTool } from '../base.js';
import { MEMORY_FILENAMES } from './readProjectMemory.js';
import { requestApproval } from '../../services/agent/approval.js';

const writeProjectMemorySchema = z.object({
  content: z.string().describe('Full markdown content for the instructions / memory file'),
  filename: z.string().optional().describe('Instructions filename (e.g. AGENT.md, CLAUDE.md)')
});

export class WriteProjectMemoryTool extends CoreTool<typeof writeProjectMemorySchema> {
  name = 'write_project_memory';
  description = 'Write or update the main project memory file. Use this when the user wants to save long-term project guidelines.';
  schema = writeProjectMemorySchema;

  async _call({ content, filename = 'AGENT.md' }: z.infer<typeof writeProjectMemorySchema>): Promise<string> {
    const ws = this.workspace;
    const normalized = filename.replace(/\\/g, '/').trim();
    if (!MEMORY_FILENAMES.includes(normalized)) {
      return `[DENIED] Invalid memory filename "${filename}". Allowed files: ${MEMORY_FILENAMES.join(', ')}`;
    }

    const fullPath = ws.resolve(normalized);
    if (!ws.isInScope(fullPath) || ws.isIgnored(fullPath)) {
      return `[DENIED] Target memory path is outside the permitted workspace scope: ${normalized}`;
    }

    const [approved, reason] = await requestApproval('file_write', `Write project memory: ${normalized}`, [fullPath]);
    if (!approved) {
      return `[DENIED] ${reason}`;
    }

    try {
      fs.mkdirSync(path.dirname(fullPath), { recursive: true });
      fs.writeFileSync(fullPath, content, { encoding: 'utf-8' });
      return `[OK] Updated project memory: ${normalized}`;
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      return `[ERROR] Failed to write memory: ${msg}`;
    }
  }
}
