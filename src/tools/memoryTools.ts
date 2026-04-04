import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import * as fs from 'fs';
import * as path from 'path';
import { Workspace } from '../core/workspace.js';

let _workspace: Workspace | null = null;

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
  _workspace = ws;
}

function requireWorkspace(): Workspace {
  if (!_workspace) {
    throw new Error('Workspace required');
  }
  return _workspace;
}

export function loadProjectMemory(workspace?: Workspace): string {
  const ws = workspace || requireWorkspace();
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

export const readProjectMemoryTool = tool(
  async () => {
    const mem = loadProjectMemory();
    if (!mem) {
      return 'No project memory file found (AGENT.md, CLAUDE.md, etc).';
    }
    return mem;
  },
  {
    name: 'read_project_memory',
    description: 'Read the project\'s persistent instructions / memory (CLAUDE.md style).',
    schema: z.object({})
  }
);

export const writeProjectMemoryTool = tool(
  async ({ content, filename = 'AGENT.md' }) => {
    const ws = requireWorkspace();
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
  },
  {
    name: 'write_project_memory',
    description: 'Write or update the main project memory file. Use this when the user wants to save long-term project guidelines.',
    schema: z.object({
      content: z.string().describe('Full markdown content for the instructions / memory file'),
      filename: z.string().optional().describe('Instructions filename (e.g. AGENT.md, CLAUDE.md)')
    })
  }
);

export const MEMORY_TOOLS = [readProjectMemoryTool, writeProjectMemoryTool];
