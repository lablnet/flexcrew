import { z } from 'zod';
import { CoreTool } from './base.js';
import { Workspace } from '../core/workspace.js';
import { previewEdit } from '../utils/diff.js';

export function setWorkspace(ws: Workspace): void {
  CoreTool.setWorkspace(ws);
}

const proposeEditSchema = z.object({
  path: z.string().describe('Relative path of the file to edit'),
  new_content: z.string().describe('The proposed full new content of the file')
});

export class ProposeEditTool extends CoreTool<typeof proposeEditSchema> {
  name = 'propose_edit';
  description = 'Propose a full-file replacement and return a unified diff for review. The agent should call this BEFORE writing if the change is large or risky.';
  schema = proposeEditSchema;

  async _call({ path: filePath, new_content }: z.infer<typeof proposeEditSchema>): Promise<string> {
    const ws = this.workspace;
    let original = ws.readFile(filePath);
    if (original.startsWith('[ERROR]')) {
      // effectively a new file creation
      original = '';
    }
    const diff = previewEdit(original, new_content, filePath);
    return `Proposed edit for ${filePath}:\n\n\`\`\`diff\n${diff}\n\`\`\``;
  }
}

const applyProposedEditSchema = z.object({
  path: z.string().describe('Relative path of the file'),
  new_content: z.string().describe('The verified full new content to write')
});

export class ApplyProposedEditTool extends CoreTool<typeof applyProposedEditSchema> {
  name = 'apply_proposed_edit';
  description = 'Apply a full replacement after the diff was reviewed (or in auto-approve mode). Prefer edit_file for small changes when possible.';
  schema = applyProposedEditSchema;

  async _call({ path: filePath, new_content }: z.infer<typeof applyProposedEditSchema>): Promise<string> {
    return this.workspace.writeFile(filePath, new_content);
  }
}

const applySearchReplaceSchema = z.object({
  path: z.string().describe('Relative path of the file to edit'),
  old_string: z.string().describe('Exact block of text in the file to replace'),
  new_string: z.string().describe('New text to replace old_string with')
});

export class ApplySearchReplaceTool extends CoreTool<typeof applySearchReplaceSchema> {
  name = 'apply_search_replace';
  description = 'Precise search-and-replace. Same semantics as edit_file. Use this (or edit_file) for small targeted changes. Prefer propose_edit first for large/risky edits.';
  schema = applySearchReplaceSchema;

  async _call({ path: filePath, old_string, new_string }: z.infer<typeof applySearchReplaceSchema>): Promise<string> {
    return this.workspace.editFile(filePath, old_string, new_string);
  }
}

export const proposeEditTool = new ProposeEditTool();
export const applyProposedEditTool = new ApplyProposedEditTool();
export const applySearchReplaceTool = new ApplySearchReplaceTool();

export const PATCH_TOOLS = [proposeEditTool, applyProposedEditTool, applySearchReplaceTool];
