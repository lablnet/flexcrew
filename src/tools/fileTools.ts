import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { Workspace } from '../core/workspace.js';
import { requestApproval } from './approval.js';

let _workspace: Workspace | null = null;

export function setWorkspace(ws: Workspace): void {
  _workspace = ws;
}

function requireWorkspace(): Workspace {
  if (!_workspace) {
    throw new Error('Workspace not configured for tools. Call setWorkspace() first.');
  }
  return _workspace;
}

export const listFilesTool = tool(
  async ({ path: dirPath = '.' }) => {
    const ws = requireWorkspace();
    try {
      const files = ws.listFiles(dirPath === '.' ? undefined : dirPath);
      if (files.length === 0) {
        return 'No files found (or directory empty/ignored).';
      }
      const shown = files.slice(0, 80);
      let tree = shown.join('\n');
      if (files.length > 80) {
        tree += `\n... (${files.length - 80} more)`;
      }
      return `Files under ${dirPath}:\n${tree}`;
    } catch (e: any) {
      return `Error listing files: ${e.message || e}`;
    }
  },
  {
    name: 'list_files',
    description: 'List files and directories in the project (or given relative path). Respects .gitignore and default ignore rules. Use this to explore the codebase structure.',
    schema: z.object({
      path: z.string().optional().describe('Relative path to list (defaults to \'.\')')
    })
  }
);

export const readFileTool = tool(
  async ({ path: filePath, start_line, end_line }) => {
    const ws = requireWorkspace();
    try {
      const content = ws.readFile(filePath);
      if (content.startsWith('[ERROR]')) {
        return content;
      }
      if (start_line !== undefined || end_line !== undefined) {
        const lines = content.split('\n');
        const s = (start_line !== undefined ? start_line : 1) - 1;
        const e = end_line !== undefined ? end_line : lines.length;
        const subContent = lines.slice(s, e).join('\n');
        return `\`\`\` ${filePath} (lines ${(start_line || 1)}-${e})\n${subContent}\n\`\`\``;
      }
      return `\`\`\` ${filePath}\n${content}\n\`\`\``;
    } catch (e: any) {
      return `Error reading ${filePath}: ${e.message || e}`;
    }
  },
  {
    name: 'read_file',
    description: 'Read the contents of a file. For large files, use start_line and end_line (1-indexed) to read specific ranges.',
    schema: z.object({
      path: z.string().describe('Relative path of the file to read'),
      start_line: z.number().optional().describe('1-indexed start line (inclusive)'),
      end_line: z.number().optional().describe('1-indexed end line (inclusive)')
    })
  }
);

export const writeFileTool = tool(
  async ({ path: filePath, content }) => {
    const ws = requireWorkspace();
    const [approved, message] = await requestApproval('file_write', `Create/overwrite file: ${filePath}`);
    if (!approved) {
      return `[DENIED BY USER] Write file was denied: ${message || ''}`;
    }
    return ws.writeFile(filePath, content);
  },
  {
    name: 'write_file',
    description: 'Write or overwrite a file with the given content. IMPORTANT: This replaces the entire file. Prefer edit_file for small targeted changes.',
    schema: z.object({
      path: z.string().describe('Relative path of the file to write'),
      content: z.string().describe('Full content to write to the file')
    })
  }
);

export const editFileTool = tool(
  async ({ path: filePath, old_string, new_string }) => {
    const ws = requireWorkspace();
    const [approved, message] = await requestApproval('file_edit', `Edit file: ${filePath}`);
    if (!approved) {
      return `[DENIED BY USER] Edit file was denied: ${message || ''}`;
    }
    return ws.editFile(filePath, old_string, new_string);
  },
  {
    name: 'edit_file',
    description: 'Perform a precise edit by replacing the first occurrence of old_string with new_string. old_string must be an exact contiguous match. Make old_string unique enough.',
    schema: z.object({
      path: z.string().describe('Relative path of the file to edit'),
      old_string: z.string().describe('Exact block of text in the file to replace'),
      new_string: z.string().describe('New text to replace old_string with')
    })
  }
);

export const grepTool = tool(
  async ({ query, glob = '*' }) => {
    const ws = requireWorkspace();
    const matches = ws.search(query, glob);
    if (matches.length === 0) {
      return `No matches for '${query}'`;
    }
    return matches.slice(0, 100).join('\n');
  },
  {
    name: 'grep',
    description: 'Search file contents across the project for a string (case-insensitive). Returns matching lines with file:line: content.',
    schema: z.object({
      query: z.string().describe('Search query string'),
      glob: z.string().optional().describe('Optional glob pattern to filter files, defaults to \'*\'')
    })
  }
);

export const projectTreeTool = tool(
  async ({ max_depth = 2 }) => {
    const ws = requireWorkspace();
    return ws.tree(max_depth);
  },
  {
    name: 'project_tree',
    description: 'Return a directory tree of the project (useful for orientation).',
    schema: z.object({
      max_depth: z.number().optional().describe('Maximum folder depth to display, defaults to 2')
    })
  }
);

export const FILE_TOOLS = [listFilesTool, readFileTool, writeFileTool, editFileTool, grepTool, projectTreeTool];
