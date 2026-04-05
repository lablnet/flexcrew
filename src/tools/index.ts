import { FILE_TOOLS } from './file/index.js';
import { FS_TOOLS } from './fs/index.js';
import { GIT_TOOLS } from './git/index.js';
import { MEMORY_TOOLS } from './memory/index.js';
import { PATCH_TOOLS } from './patch/index.js';
import { SEARCH_TOOLS } from './search/index.js';
import { SHELL_TOOLS } from './shell/index.js';
import { WEB_TOOLS } from './web/index.js';
import { askMultipleChoiceTool } from './askMultipleChoice/index.js';
import { SUBAGENT_TOOLS } from './subagent/index.js';
import { TASK_TOOLS } from './task/index.js';
import { SANDBOX_TOOLS } from './sandbox/index.js';
import { MCP_TOOLS } from './mcp/index.js';
import { SYSTEM_TOOLS } from './system/index.js';
import { CoreTool } from './base.js';
import { Workspace } from '../core/workspace.js';

export const ALL_TOOLS = [
  ...FILE_TOOLS,
  ...SEARCH_TOOLS,
  ...WEB_TOOLS,
  ...FS_TOOLS,
  ...GIT_TOOLS,
  ...PATCH_TOOLS,
  ...MEMORY_TOOLS,
  ...SHELL_TOOLS,
  ...SUBAGENT_TOOLS,
  ...TASK_TOOLS,
  ...SANDBOX_TOOLS,
  ...MCP_TOOLS,
  ...SYSTEM_TOOLS,
  askMultipleChoiceTool,
];

export function configureTools(workspace: Workspace): void {
  CoreTool.setWorkspace(workspace);
}
