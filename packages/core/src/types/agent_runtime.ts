import type { AgentScope } from '../agent/scope.js';
import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import type { BaseMessage } from '@langchain/core/messages';
import type { RunnableConfig } from '@langchain/core/runnables';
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
import type { TaskTodo } from './taskTodo.js';
import type { SubagentEntry } from './subagent.js';
import type { SkillMeta } from './skill.js';
import type { SessionStorageProvider, StorageProvider } from '../services/storage/types.js';

export interface ConversationBranch {
  parentSessionName: string;
  todos: TaskTodo[];
  subagents: Map<string, SubagentEntry>;
}

export interface AgentGraphResult {
  messages?: BaseMessage[];
  [key: string]: unknown;
}

/** Operations the agent uses from its compiled conversation graph. */
export interface AgentGraph {
  invoke(input: { messages: BaseMessage[] }, config?: RunnableConfig): Promise<AgentGraphResult>;
  getState(config: RunnableConfig): Promise<{ values: { messages?: BaseMessage[] }; config?: RunnableConfig }>;
  updateState(config: RunnableConfig, values: { messages: BaseMessage[] }): Promise<unknown>;
}

/** Shared agent internals passed to extracted modules. */
export interface AgentRuntime {
  config: AgentConfig;
  workspace: Workspace;
  llm: BaseChatModel;
  modelName: string;
  context: ContextManager;
  graph: AgentGraph;
  sessionStore: SessionStorageProvider | SessionStore;
  storageProvider: StorageProvider;
  editSnapshots: EditSnapshotStore;
  checkpointer: FileCheckpointSaver;
  hookManager: HookManager;
  budget: BudgetTracker;
  sessionName: string;
  /** Per-session state (approvals, stop signal, todos, bridges) when the host runs several agents. */
  scope?: AgentScope;
  conversationBranch?: ConversationBranch;
  lastAutoCompact?: string;
  /** `callId` identifies the call, so a host can pair a start with its end when calls run at the same time. */
  onToolStart?: (name: string, input: unknown, callId?: string) => void;
  onToolEnd?: (name: string, output: unknown, callId?: string) => void;
  /** Messages the user sent while this agent's turn runs, waiting for its next model call (`services/agent/steering.ts`). */
  pendingSteering?: Array<{ id: string; text: string }>;
  /** Messages the user sent mid-turn were just handed to the model (`services/agent/steering.ts`). */
  onSteered?: (messages: Array<{ id: string; text: string; attachments?: import('./attachment.js').MessageAttachment[] }>) => void;
  onSupervisorDelegate?: (event: { fromRole: AgentRole; toRole: AgentRole }) => void;
  extraTools: StructuredTool[];
  mcpTools: StructuredTool[];
  pluginSkillPrompt: string;
  /** Skills contributed by plugins; surfaced through the skill catalog, not inlined. */
  pluginSkills: SkillMeta[];
  role: AgentRole;
  agentMode: AgentMode;
  applyExtensions(manager: PluginManager): void;
  applyMcpTools(manager: McpManager): void;
  askSideQuestion(prompt: string): Promise<string>;
  setGraph(graph: AgentGraph): void;
  setSessionName(name: string): void;
}
