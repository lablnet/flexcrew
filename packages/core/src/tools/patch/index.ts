import { ProposeEditTool } from './proposeEdit.js';
import { ApplyProposedEditTool } from './applyProposedEdit.js';
import { ApplySearchReplaceTool } from './applySearchReplace.js';

export const proposeEditTool = new ProposeEditTool();
export const applyProposedEditTool = new ApplyProposedEditTool();
export const applySearchReplaceTool = new ApplySearchReplaceTool();

export const PATCH_TOOLS = [
  proposeEditTool,
  applyProposedEditTool,
  applySearchReplaceTool
];
