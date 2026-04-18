import { z } from 'zod';
import * as fs from 'fs';
import * as path from 'path';
import { CoreTool } from '../base.js';
import { MEMORY_FILENAMES } from './readProjectMemory.js';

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
    let targetFile = filename;
    
    const isOk = MEMORY_FILENAMES.includes(targetFile) || targetFile.startsWith('.agentbuild/');
    if (!isOk) {
      targetFile = 'AGENT.md';
    }

    const fullPath = ws.resolve(targetFile);
    try {
      fs.mkdirSync(path.dirname(fullPath), { recursive: true });
      fs.writeFileSync(fullPath, content, { encoding: 'utf-8' });
      return `[OK] Updated project memory: ${targetFile}`;
    } catch (e: any) {
      return `[ERROR] Failed to write memory: ${e.message || e}`;
    }
  }
}
