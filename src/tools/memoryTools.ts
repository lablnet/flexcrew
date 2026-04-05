import { z } from 'zod';
import * as fs from 'fs';
import * as path from 'path';
import { CoreTool } from './base.js';
import { Workspace } from '../core/workspace.js';

export const MEMORY_FILENAMES = [
  'AGENT.md',
  'AGENTS.md',
  'CLAUDE.md',
  'CLAUDE.local.md',
  '.agentbuild/instructions.md',
  '.agentbuild/memory.md',
  'AGENTBUILD.md',
];

export function setWorkspace(ws: Workspace): void {
  CoreTool.setWorkspace(ws);
}

export function loadProjectMemory(workspace?: Workspace): string {
  const ws = workspace || CoreTool.workspace;
  for (const filename of MEMORY_FILENAMES) {
    const fullPath = ws.resolve(filename);
    if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
      try {
        const content = fs.readFileSync(fullPath, { encoding: 'utf-8' });
        return `# Project Memory (${filename})\n\n${content}`;
      } catch (e) {
        // ignore
      }
    }
  }
  return '';
}

const readProjectMemorySchema = z.object({});

export class ReadProjectMemoryTool extends CoreTool<typeof readProjectMemorySchema> {
  name = 'read_project_memory';
  description = 'Read the project\'s persistent instructions / memory (CLAUDE.md style).';
  schema = readProjectMemorySchema;

  async _call(): Promise<string> {
    const mem = loadProjectMemory();
    if (!mem) {
      return 'No project memory file found (AGENT.md, CLAUDE.md, etc).';
    }
    return mem;
  }
}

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
    
    // Validate target memory filename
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

export const readProjectMemoryTool = new ReadProjectMemoryTool();
export const writeProjectMemoryTool = new WriteProjectMemoryTool();

export const MEMORY_TOOLS = [readProjectMemoryTool, writeProjectMemoryTool];
