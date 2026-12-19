import { FILESYSTEM_TOOLS } from './filesystem/index.js';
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
import { WORKFLOW_TOOLS } from './workflow/index.js';
import { NETWORK_TOOLS } from './network/index.js';
import { CODEINTEL_TOOLS } from './codeintel/index.js';
import { DESKTOP_TOOLS } from './desktop/index.js';
import { DESKTOP_CONTROL_TOOLS } from './desktopControl/index.js';
import { APP_CONTROL_TOOLS } from './appControl/index.js';
import { WEB_BROWSER_TOOLS } from './webBrowser/index.js';
import { TERMINAL_TOOLS } from './terminal/index.js';
import { REVIEW_TOOLS } from './review/index.js';
import { SESSION_TOOLS } from './sessions/index.js';
import { PREVIEW_TOOLS } from './preview/index.js';
import { PULL_REQUEST_TOOLS } from './pullRequests/index.js';
import { CompareToDesignTool } from './design/compareToDesign.js';
import { ORCHESTRATION_TOOLS } from './orchestration/index.js';
import { COWORK_TOOLS } from './cowork/index.js';
import { FinanceAnalyzeTool } from './finance/analyze.js';
import { FinanceProposeEditTool } from './finance/proposeEdit.js';
import { FinanceMarketTool } from './finance/market.js';
import { DESIGN_TOOLS } from './design/index.js';
import { DIAGRAM_TOOLS } from './diagram/index.js';
import { SKILL_TOOLS } from './skills/index.js';
import { SERVER_TOOLS } from './server/index.js';
import {
  DataHubBrowserTool,
  SaveTemplateTool,
  ValidateTemplateTool,
  GetTemplateTool,
  DiscoverAndExtractTool,
  RunTemplateTool,
  ListDatasetsTool,
  ExportDatasetTool,
  DiffDatasetsTool,
} from './datahub/index.js';
import { CoreTool } from './base.js';
import { Workspace } from '../workspace/Workspace.js';
import { StructuredTool } from '@langchain/core/tools';

export { DIAGRAM_TOOLS };
/** Finance tools bound to the saved workspace snapshot of a Finance turn. */
const FINANCE_WORKSPACE_TOOLS = [new FinanceAnalyzeTool(), new FinanceProposeEditTool()];
/**
 * Every Finance tool. The market tool reaches external providers, so it is only given to the
 * Finance agent (agent/graph/builder.ts) and is deliberately not part of the global tool list.
 */
export const FINANCE_TOOLS = [...FINANCE_WORKSPACE_TOOLS, new FinanceMarketTool()];


export const DATAHUB_TOOLS = [
  new DataHubBrowserTool(),
  new SaveTemplateTool(),
  new ValidateTemplateTool(),
  new GetTemplateTool(),
  new DiscoverAndExtractTool(),
  new RunTemplateTool(),
  new ListDatasetsTool(),
  new ExportDatasetTool(),
  new DiffDatasetsTool(),
];

const ALL_TOOLS_RAW = [
  ...FILESYSTEM_TOOLS,
  ...SEARCH_TOOLS,
  ...WEB_TOOLS,
  ...GIT_TOOLS,
  ...PATCH_TOOLS,
  ...MEMORY_TOOLS,
  ...SHELL_TOOLS,
  ...SUBAGENT_TOOLS,
  ...TASK_TOOLS,
  ...SANDBOX_TOOLS,
  ...MCP_TOOLS,
  ...SYSTEM_TOOLS,
  ...WORKFLOW_TOOLS,
  ...NETWORK_TOOLS,
  ...CODEINTEL_TOOLS,
  ...DESKTOP_TOOLS,
  ...DESKTOP_CONTROL_TOOLS,
  ...APP_CONTROL_TOOLS,
  ...WEB_BROWSER_TOOLS,
  ...TERMINAL_TOOLS,
  ...REVIEW_TOOLS,
  ...SESSION_TOOLS,
  ...PREVIEW_TOOLS,
  ...PULL_REQUEST_TOOLS,
  new CompareToDesignTool(),
  ...ORCHESTRATION_TOOLS,
  ...COWORK_TOOLS,
  ...DESIGN_TOOLS,
  ...DIAGRAM_TOOLS,
  ...DATAHUB_TOOLS,
  ...FINANCE_WORKSPACE_TOOLS,
  ...SKILL_TOOLS,
  // Saved remote machines (`docs/server-agent.md`): every change asks through `server_change`.
  ...SERVER_TOOLS,
  askMultipleChoiceTool,
];

export function filterTools(
  tools: StructuredTool[],
  allowed?: string[],
  disallowed?: string[]
): StructuredTool[] {
  let filtered = tools;

  if (allowed && allowed.length > 0) {
    const set = new Set(allowed.map(s => s.toLowerCase()));
    filtered = filtered.filter(t => set.has(t.name.toLowerCase()));
  }

  if (disallowed && disallowed.length > 0) {
    const set = new Set(disallowed.map(s => s.toLowerCase()));
    filtered = filtered.filter(t => !set.has(t.name.toLowerCase()));
  }

  return filtered;
}

export function getAllTools(allowed?: string[], disallowed?: string[]): StructuredTool[] {
  return filterTools(ALL_TOOLS_RAW, allowed, disallowed);
}

export const ALL_TOOLS = ALL_TOOLS_RAW;

export function configureTools(workspace: Workspace): void {
  CoreTool.setWorkspace(workspace);
}