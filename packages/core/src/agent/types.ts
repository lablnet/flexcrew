import { StructuredTool } from '@langchain/core/tools';
import { AgentConfig } from '../types/core.js';
import { AgentMode, AgentRole } from '../types/agent.js';
import { ContextManager } from '../context/manager.js';
import { Workspace } from '../workspace/Workspace.js';
import { HookManager } from './hooks.js';
import { PluginManager } from '../plugins/PluginManager.js';
import { McpManager } from '../services/mcp/manager.js';
import { SessionStore } from '../services/sessionStore.js';
import { EditSnapshotStore } from '../services/editSnapshotStore.js';
import { FileCheckpointSaver } from '../services/fileCheckpointer.js';
import { BudgetTracker } from '../services/budget.js';

/** Shared agent internals passed to extracted modules. */
export interface AgentRuntime {
  config: AgentConfig;
  workspace: Workspace;
  llm: any;
  modelName: string;
  context: ContextManager;
  graph: any;
  sessionStore: SessionStore;
  editSnapshots: EditSnapshotStore;
  checkpointer: FileCheckpointSaver;
  hookManager: HookManager;
  budget: BudgetTracker;
  sessionName: string;
  lastAutoCompact?: string;
  extraTools: StructuredTool[];
  mcpTools: StructuredTool[];
  pluginSkillPrompt: string;
  role: AgentRole;
  agentMode: AgentMode;
  applyExtensions(manager: PluginManager): void;
  applyMcpTools(manager: McpManager): void;
  askSideQuestion(prompt: string): Promise<string>;
  setGraph(graph: any): void;
  setSessionName(name: string): void;
}
