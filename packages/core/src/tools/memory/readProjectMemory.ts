import { z } from 'zod';
import * as fs from 'fs';
import { CoreTool } from '../base.js';
import { Workspace } from '../../workspace/Workspace.js';

export const MEMORY_FILENAMES = [
  'AGENT.md',
  'AGENTS.md',
  'CLAUDE.md',
  'CLAUDE.local.md',
  '.flexcrew/instructions.md',
  '.flexcrew/memory.md',
  'FLEXCREW.md',
  // Compatibility with existing project instructions.
  '.agentbuild/instructions.md',
  '.agentbuild/memory.md',
  'AGENTBUILD.md',
];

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
