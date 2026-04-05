import { z } from 'zod';
import { CoreTool } from './base.js';
import { Workspace } from '../core/workspace.js';
import { requestApproval } from './approval.js';

export function setWorkspace(ws: Workspace): void {
  CoreTool.setWorkspace(ws);
}

const listFilesSchema = z.object({
  path: z.string().optional().describe("Relative path to list (defaults to '.')")
});

export class ListFilesTool extends CoreTool<typeof listFilesSchema> {
  name = 'list_files';
  description = 'List files and directories in the project (or given relative path). Respects .gitignore and default ignore rules. Use this to explore the codebase structure.';
  schema = listFilesSchema;

  async _call({ path: dirPath = '.' }: z.infer<typeof listFilesSchema>): Promise<string> {
    try {
      const files = this.workspace.listFiles(dirPath === '.' ? undefined : dirPath);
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
  }
}

const readFileSchema = z.object({
  path: z.string().describe('Relative path of the file to read'),
  start_line: z.number().optional().describe('1-indexed start line (inclusive)'),
  end_line: z.number().optional().describe('1-indexed end line (inclusive)')
});

export class ReadFileTool extends CoreTool<typeof readFileSchema> {
  name = 'read_file';
  description = 'Read the contents of a file. For large files, use start_line and end_line (1-indexed) to read specific ranges.';
  schema = readFileSchema;

  async _call({ path: filePath, start_line, end_line }: z.infer<typeof readFileSchema>): Promise<string> {
    try {
      const content = this.workspace.readFile(filePath);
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
  }
}

const writeFileSchema = z.object({
  path: z.string().describe('Relative path of the file to write'),
  content: z.string().describe('Full content to write to the file')
});

export class WriteFileTool extends CoreTool<typeof writeFileSchema> {
  name = 'write_file';
  description = 'Write or overwrite a file with the given content. IMPORTANT: This replaces the entire file. Prefer edit_file for small targeted changes.';
  schema = writeFileSchema;

  async _call({ path: filePath, content }: z.infer<typeof writeFileSchema>): Promise<string> {
    const [approved, message] = await requestApproval('file_write', `Create/overwrite file: ${filePath}`);
    if (!approved) {
      return `[DENIED BY USER] Write file was denied: ${message || ''}`;
    }
    return this.workspace.writeFile(filePath, content);
  }
}

const editFileSchema = z.object({
  path: z.string().describe('Relative path of the file to edit'),
  old_string: z.string().describe('Exact block of text in the file to replace'),
  new_string: z.string().describe('New text to replace old_string with')
});

export class EditFileTool extends CoreTool<typeof editFileSchema> {
  name = 'edit_file';
  description = 'Perform a precise edit by replacing the first occurrence of old_string with new_string. old_string must be an exact contiguous match. Make old_string unique enough.';
  schema = editFileSchema;

  async _call({ path: filePath, old_string, new_string }: z.infer<typeof editFileSchema>): Promise<string> {
    const [approved, message] = await requestApproval('file_edit', `Edit file: ${filePath}`);
    if (!approved) {
      return `[DENIED BY USER] Edit file was denied: ${message || ''}`;
    }
    return this.workspace.editFile(filePath, old_string, new_string);
  }
}

const grepSchema = z.object({
  query: z.string().describe('Search query string'),
  glob: z.string().optional().describe("Optional glob pattern to filter files, defaults to '*'")
});

export class GrepTool extends CoreTool<typeof grepSchema> {
  name = 'grep';
  description = 'Search file contents across the project for a string (case-insensitive). Returns matching lines with file:line: content.';
  schema = grepSchema;

  async _call({ query, glob = '*' }: z.infer<typeof grepSchema>): Promise<string> {
    const matches = this.workspace.search(query, glob);
    if (matches.length === 0) {
      return `No matches for '${query}'`;
    }
    return matches.slice(0, 100).join('\n');
  }
}

const projectTreeSchema = z.object({
  max_depth: z.number().optional().describe('Maximum folder depth to display, defaults to 2')
});

export class ProjectTreeTool extends CoreTool<typeof projectTreeSchema> {
  name = 'project_tree';
  description = 'Return a directory tree of the project (useful for orientation).';
  schema = projectTreeSchema;

  async _call({ max_depth = 2 }: z.infer<typeof projectTreeSchema>): Promise<string> {
    return this.workspace.tree(max_depth);
  }
}

export const listFilesTool = new ListFilesTool();
export const readFileTool = new ReadFileTool();
export const writeFileTool = new WriteFileTool();
export const editFileTool = new EditFileTool();
export const grepTool = new GrepTool();
export const projectTreeTool = new ProjectTreeTool();

export const FILE_TOOLS = [
  listFilesTool,
  readFileTool,
  writeFileTool,
  editFileTool,
  grepTool,
  projectTreeTool
];
