import { FILE_TOOLS, setWorkspace as setFileWorkspace } from './fileTools.js';
import { FS_TOOLS, setWorkspace as setFsWorkspace } from './fsTools.js';
import { GIT_TOOLS, setWorkspace as setGitWorkspace } from './gitTools.js';
import { MEMORY_TOOLS, setWorkspace as setMemoryWorkspace } from './memoryTools.js';
import { PATCH_TOOLS, setWorkspace as setPatchWorkspace } from './patchTools.js';
import { SEARCH_TOOLS, setWorkspace as setSearchWorkspace } from './searchTools.js';
import { SHELL_TOOLS, setWorkspace as setShellWorkspace } from './shellTools.js';
import { WEB_TOOLS } from './webTools.js';
import { askMultipleChoiceTool } from './askMultipleChoice.js';
import { SUBAGENT_TOOLS, setWorkspace as setSubagentWorkspace } from './subagentTools.js';
import { TASK_TOOLS, setWorkspace as setTaskWorkspace } from './taskTools.js';
import { SANDBOX_TOOLS, setWorkspace as setSandboxWorkspace } from './sandboxTools.js';
import { MCP_TOOLS, setWorkspace as setMcpWorkspace } from './mcpTools.js';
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
  askMultipleChoiceTool,
];

export function configureTools(workspace: Workspace): void {
  setFileWorkspace(workspace);
  setSearchWorkspace(workspace);
  setFsWorkspace(workspace);
  setGitWorkspace(workspace);
  setPatchWorkspace(workspace);
  setMemoryWorkspace(workspace);
  setShellWorkspace(workspace);
  setSubagentWorkspace(workspace);
  setTaskWorkspace(workspace);
  setSandboxWorkspace(workspace);
  setMcpWorkspace(workspace);
}
