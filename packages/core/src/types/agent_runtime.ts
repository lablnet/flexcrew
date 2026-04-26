import { StructuredTool } from '@langchain/core/tools';
import { ContextManager } from '../context/manager.js';
import { HookManager } from '../agent/hooks.js';
import { PluginManager } from '../plugins/PluginManager.js';
import { McpManager } from '../services/mcp/manager.js';
import { SessionStore } from '../services/session/sessionStore.js';
import { EditSnapshotStore } from '../services/agent/editSnapshotStore.js';
import { FileCheckpointSaver } from '../services/session/fileCheckpointer.js';
import { BudgetTracker } from '../services/agent/budget.js';
import { Workspace } from '../workspace/Workspace.js';
import { AgentConfig } from './core.js';
import { AgentMode, AgentRole } from './agent.js';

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