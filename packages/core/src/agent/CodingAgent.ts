import { StructuredTool } from '@langchain/core/tools';
import { Workspace } from '../workspace/Workspace.js';
import { AgentConfig, ContextUsage } from '../types/core.js';
import { ContextManager } from '../context/manager.js';
import { createChatModel, getModelDisplayName } from '../llm/factory.js';
import { configureTools } from '../tools/registry.js';
import { BudgetTracker } from '../services/budget.js';
import { setParentAgent } from '../tools/subagent/index.js';
import { HookManager } from './hooks.js';
import { SessionStore } from '../services/sessionStore.js';
import { EditSnapshotStore } from '../services/editSnapshotStore.js';
import { FileCheckpointSaver } from '../services/fileCheckpointer.js';
import { PluginManager } from '../plugins/PluginManager.js';
import { McpManager } from '../services/mcp/manager.js';
import { resolveSessionName } from '../services/sessionResolver.js';
import { DEFAULT_AGENT_CONFIG } from './constants.js';
import { AgentRuntime } from './types.js';
import { buildSystemPrompt } from './prompt/builder.js';
import { createAgentGraph } from './graph/builder.js';
import { applyExtensions as applyPluginExtensions, applyMcpTools as applyMcpToolSet } from './extensions.js';
import { loadInitialMemory } from './lifecycle/memory.js';
import {
  loadHistory,
  saveHistory,
  listSessions,
  loadSession,
} from './lifecycle/history.js';
import { listCheckpoints, rewind as rewindToCheckpoint } from './lifecycle/checkpoints.js';
import {
  invokeAgent,
  getLastAiContent,
  getRecentToolActivity,
} from './invoke.js';

/**
 * Main agent class that handles the lifecycle of an agent.
 */
export class CodingAgent implements AgentRuntime {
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
  extraTools: StructuredTool[] = [];
  mcpTools: StructuredTool[] = [];
  pluginSkillPrompt = '';
  budget: BudgetTracker;
  sessionName: string;
  /** Set when auto-compact runs at the start of a turn; cleared after the host reads it. */
  lastAutoCompact?: string;

  /**
   * Creates a new CodingAgent.
   *
   * @param config Agent configuration. If not provided, uses defaults.
   * @param workspace Workspace for file operations. If not provided, creates a new one.
   * @param extraTools Additional tools to register with the agent.
   * 
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   */
  constructor(config?: AgentConfig, workspace?: Workspace, extraTools: StructuredTool[] = []) {
    this.config = config || { ...DEFAULT_AGENT_CONFIG };

    // Use provided workspace or create a new one
    this.workspace = workspace || new Workspace(this.config.projectRoot, this.config.respectGitignore);

    // Configure base tools
    configureTools(this.workspace);

    // Set parent agent for subagents
    setParentAgent(this);

    // Create chat model
    this.llm = createChatModel(this.config);

    // Get model display name
    this.modelName = getModelDisplayName(this.llm);

    // Create context manager
    this.context = new ContextManager(this.config.contextWindow, this.config.model);

    // Create session store
    this.sessionStore = new SessionStore(this.config.projectRoot);

    // Create edit snapshots store
    this.editSnapshots = new EditSnapshotStore(this.config.projectRoot);

    this.checkpointer = new FileCheckpointSaver(this.config.projectRoot);
    this.budget = new BudgetTracker();
    this.sessionName = resolveSessionName(this.config);

    // Create hook manager
    this.hookManager = new HookManager(this.config.projectRoot);
    this.extraTools = extraTools;

    // Build system prompt
    const systemPrompt = buildSystemPrompt(this);

    // Set system prompt
    this.context.setSystemPrompt(systemPrompt);

    // Create graph
    this.graph = createAgentGraph(this, systemPrompt);

    // Load initial memory
    loadInitialMemory(this);
    // Load history
    loadHistory(this);
  }

  /**
   * Set graph.
   *
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   * @param graph Graph
   */
  setGraph(graph: any): void {
    this.graph = graph;
  }

  /**
   * Set session name.
   *
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   * @param name Session name
   */
  setSessionName(name: string): void {
    this.sessionName = name;
  }

  /**
   * Hot-reload plugin tools and skill prompts without restarting the TUI.
   * Called by PluginHost on startup and via /reload-plugins.
   *
   * @param manager Plugin manager with freshly loaded extensions
   *
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   */
  applyExtensions(manager: PluginManager): void {
    applyPluginExtensions(this, manager);
  }

  /**
   * Hot-reload MCP tools discovered from configured servers.
   * Called by McpHost on startup and via /reload-mcp.
   *
   * @param manager MCP manager with active connections
   *
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   */
  applyMcpTools(manager: McpManager): void {
    applyMcpToolSet(this, manager);
  }

  /**
   * Invoke the agent with the given input.
   *
   * @param userInput Input to the agent
   * @param attachedContext Optional attached context
   * @param maxToolCalls Optional maximum number of tool calls
   * @param runConfig Optional run configuration
   * @returns Invocation result
   *
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   */
  async invoke(
    userInput: string,
    attachedContext?: string,
    maxToolCalls?: number,
    runConfig?: any
  ): Promise<any> {
    return invokeAgent(this, userInput, attachedContext, maxToolCalls, runConfig);
  }

  /**
   * Ask a side question to the agent.
   *
   * @param prompt Question to ask
   * @returns Answer to the question
   *
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   */
  async askSideQuestion(prompt: string): Promise<string> {
    const response = await this.llm.invoke([{ role: 'user', content: prompt }]);
    const content = response.content;
    return typeof content === 'string' ? content : JSON.stringify(content);
  }

  /**
   * Get context summary.
   *
   * @returns Context summary
   *
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   */
  getContextSummary(): string {
    return this.context.summary();
  }

  /**
   * Reset the agent.
   *
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   */
  reset(): void {
    this.context.reset();
  }

  /**
   * Get last AI content.
   *
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   * @returns Last AI content
   */
  getLastAiContent(): string {
    return getLastAiContent(this);
  }

  /**
   * Get recent tool activity.
   *
   * @param limit Number of recent tool activities to get
   * @returns Array of recent tool activities
   *
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   */
  getRecentToolActivity(limit: number = 5): string[] {
    return getRecentToolActivity(this, limit);
  }

  /**
   * Attach file content to the context.
   *
   * @param relPath Relative path to the file
   * @param content File content
   * @returns Token count
   *
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   */
  attachFileContent(relPath: string, content: string): number {
    return this.context.attachFile(relPath, content);
  }

  /**
   * Get current usage.
   *
   * @returns Tuple of [token count, cost, budget remaining]
   *
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   */
  get usage(): [number, number, number] {
    return this.context.getUsage();
  }

  /**
   * Get detailed context window usage (used, total, remaining, percent).
   */
  getContextUsage(): ContextUsage {
    return this.context.getContextUsage();
  }

  /**
   * Compact history.
   *
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   * @returns Compacted history
   */
  compactHistory(): string {
    return this.context.compactHistory();
  }

  /**
   * List sessions.
   *
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   * @returns Array of sessions
   */
  listSessions() {
    return listSessions(this);
  }

  /**
   * Load session.
   *
   * @param name Session name
   * 
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   * @returns Boolean indicating success
   */
  loadSession(name: string): boolean {
    return loadSession(this, name);
  }

  /**
   * List checkpoints.
   *
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   * @returns Array of checkpoints
   */
  async listCheckpoints() {
    return listCheckpoints(this);
  }

  /**
   * Rewind to a checkpoint.
   *
   * @param checkpointId Checkpoint ID
   *
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   * @returns Message indicating success or failure
   */
  async rewind(checkpointId?: string): Promise<string> {
    return rewindToCheckpoint(this, checkpointId);
  }

  /**
   * Save history.
   *
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   */
  saveHistory(): void {
    saveHistory(this);
  }

  /**
   * Load history.
   *
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   */
  loadHistory(): void {
    loadHistory(this);
  }
}
