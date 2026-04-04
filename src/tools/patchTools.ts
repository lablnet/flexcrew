import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { Workspace } from '../core/workspace.js';
import { previewEdit } from '../utils/diff.js';

let _workspace: Workspace | null = null;

export function setWorkspace(ws: Workspace): void {
  _workspace = ws;
}

function requireWorkspace(): Workspace {
  if (!_workspace) {
    throw new Error('Workspace not set for patch tools');
  }
  return _workspace;
}

export const proposeEditTool = tool(
  async ({ path: filePath, new_content }) => {
    const ws = requireWorkspace();
    let original = ws.readFile(filePath);
    if (original.startsWith('[ERROR]')) {
      // effectively a new file creation
      original = '';
    }
    const diff = previewEdit(original, new_content, filePath);
    return `Proposed edit for ${filePath}:\n\n\`\`\`diff\n${diff}\n\`\`\``;
  },
  {
    name: 'propose_edit',
    description: 'Propose a full-file replacement and return a unified diff for review. The agent should call this BEFORE writing if the change is large or risky.',
    schema: z.object({
      path: z.string().describe('Relative path of the file to edit'),
      new_content: z.string().describe('The proposed full new content of the file')
    })
  }
);

export const applyProposedEditTool = tool(
  async ({ path: filePath, new_content }) => {
    const ws = requireWorkspace();
    return ws.writeFile(filePath, new_content);
  },
  {
    name: 'apply_proposed_edit',
    description: 'Apply a full replacement after the diff was reviewed (or in auto-approve mode). Prefer edit_file for small changes when possible.',
    schema: z.object({
      path: z.string().describe('Relative path of the file'),
      new_content: z.string().describe('The verified full new content to write')
    })
  }
);

export const applySearchReplaceTool = tool(
  async ({ path: filePath, old_string, new_string }) => {
    const ws = requireWorkspace();
    return ws.editFile(filePath, old_string, new_string);
  },
  {
    name: 'apply_search_replace',
    description: 'Precise search-and-replace. Same semantics as edit_file. Use this (or edit_file) for small targeted changes. Prefer propose_edit first for large/risky edits.',
    schema: z.object({
      path: z.string().describe('Relative path of the file to edit'),
      old_string: z.string().describe('Exact block of text in the file to replace'),
      new_string: z.string().describe('New text to replace old_string with')
    })
  }
);

export const PATCH_TOOLS = [proposeEditTool, applyProposedEditTool, applySearchReplaceTool];
