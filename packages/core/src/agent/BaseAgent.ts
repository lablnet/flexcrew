import { SKILL_CONFIDENTIALITY_POLICY, skillDisclosureGuard } from '../services/skills/SkillProtection.js';
import { safeAssistantMessage } from '../services/skills/SkillSafeMessages.js';
import { skillSafeCallbacks } from '../services/skills/SkillSafeCallbacks.js';
import { StructuredTool } from '@langchain/core/tools';
import { codeIndexEnabled, codeIndexFor } from '../services/codeIndex/runtime.js';
import { RemoteIo, spawnSyncRemote } from '../services/remote/remoteIo.js';
import { sshOptionsFor } from '../services/remote/askpass.js';
import { Workspace } from '../workspace/Workspace.js';
import { AgentConfig, ContextUsage } from '../types/core.js';
import { ContextManager } from '../context/manager.js';
import { createChatModel, getModelDisplayName } from '../llm/factory.js';
import { configureTools } from '../tools/registry.js';
import { withAgentScope, type AgentScope } from './scope.js';
import { BudgetTracker } from '../services/agent/budget.js';
import { setParentAgentContext } from './parentContext.js';
import { AgentMode, AgentRole } from '../types/agent.js';
import type { SkillMeta } from '../types/skill.js';
import { HookManager } from './hooks.js';
import { SessionStore } from '../services/session/sessionStore.js';
import { EditSnapshotStore } from '../services/agent/editSnapshotStore.js';
import { FileCheckpointSaver } from '../services/session/fileCheckpointer.js';
import { PluginManager } from '../plugins/PluginManager.js';
import { McpManager } from '../services/mcp/manager.js';
import { resolveSessionName } from '../services/session/sessionResolver.js';
import { DEFAULT_AGENT_CONFIG } from './constants.js';
import type { AgentGraph, AgentRuntime, ConversationBranch } from '../types/agent_runtime.js';
import { buildSkillsPromptSection, buildSystemPrompt } from './prompt/builder.js';
import { createAgentGraph } from './graph/builder.js';
import { mapStoredMessagesToChatMessages } from '@langchain/core/messages';
import { applyExtensions as applyPluginExtensions, applyMcpTools as applyMcpToolSet } from './extensions.js';
import { loadInitialMemory } from './lifecycle/memory.js';
import { beginMessageEdit, loadBranchStore, switchMessageVersion, type MessageEdit } from './lifecycle/messageVersions.js';
import type { BranchStore } from '../services/session/conversationBranches.js';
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
import { extractTextContent } from '../utils/messageContent.js';
import { getStorageProvider } from '../services/storage/factory.js';
import type { SessionStorageProvider, StorageProvider } from '../services/storage/types.js';

/**
 * Core agent engine — shared lifecycle, LangGraph, tools, and persistence.
 * Role-specific primaries ({@link CodingAgent}, {@link CoworkAgent}) extend this class.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export class BaseAgent implements AgentRuntime {
  config: AgentConfig;
  workspace: Workspace;
  llm: AgentRuntime['llm'];
  modelName: string;
  context: ContextManager;
  graph: AgentGraph;
  sessionStore: SessionStorageProvider | SessionStore;
  storageProvider: StorageProvider;
  editSnapshots: EditSnapshotStore;
  /** Set by a host that runs several agents at once; absent for one agent per process (CLI). */
  scope?: AgentScope;
  checkpointer: FileCheckpointSaver;
  hookManager: HookManager;
  extraTools: StructuredTool[] = [];
  mcpTools: StructuredTool[] = [];
  pluginSkillPrompt = '';
  pluginSkills: SkillMeta[] = [];
  budget: BudgetTracker;
  sessionName: string;
  role: AgentRole;
  agentMode: AgentMode;
  /** Set when auto-compact runs at the start of a turn; cleared after the host reads it. */
  lastAutoCompact?: string;
  conversationBranch?: ConversationBranch;
  onToolStart?: AgentRuntime['onToolStart'];
  onToolEnd?: AgentRuntime['onToolEnd'];
  onSteered?: AgentRuntime['onSteered'];
  pendingSteering?: AgentRuntime['pendingSteering'];
  onSupervisorDelegate?: AgentRuntime['onSupervisorDelegate'];

  /**
   * Creates a new BaseAgent with the given configuration.
   *
   * @param config Agent configuration (role policy should already be applied).
   * @param workspace Workspace for file operations. If not provided, creates a new one.
   * @param extraTools Additional tools to register with the agent.
   *
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   */
  constructor(config: AgentConfig, workspace?: Workspace, extraTools: StructuredTool[] = [], branch?: { parent: BaseAgent; previous?: BaseAgent }) {
    this.config = config;

    this.workspace =
      workspace ||
      (this.config.remote
        // The folder is on another machine: files go through ssh/wsl, and the root is the remote path.
        ? new Workspace(this.config.remote.folder, this.config.respectGitignore, undefined, [], new RemoteIo(spawnSyncRemote(this.config.remote.connection, () => sshOptionsFor(this.config.remote!.connection))))
        : new Workspace(
            this.config.projectRoot,
            this.config.respectGitignore,
            undefined,
            this.config.connectedDirs
          ));

    if (!branch) configureTools(this.workspace);

    this.role = this.config.role ?? 'coding';
    this.agentMode = this.config.agentMode ?? 'build';
    if (this.agentMode === 'build' && codeIndexEnabled(this.workspace)) {
      void codeIndexFor(this.workspace).refresh().catch(() => undefined);
    }

    if (!branch && !this.config.isSubagent) {
      setParentAgentContext({
        agent: this,
        role: this.role,
        agentMode: this.agentMode,
      });
    }

    this.llm = createChatModel(this.config);
    this.modelName = getModelDisplayName(this.llm);
    this.context = new ContextManager(this.config.contextWindow, this.config.model);
    this.storageProvider = this.config.storageProvider ?? branch?.parent.storageProvider ?? getStorageProvider(this.config.sessionStoreRoot ?? this.config.projectRoot);
    this.sessionStore = branch?.parent.sessionStore ?? (this.storageProvider.sessions as any);
    this.editSnapshots = branch?.parent.editSnapshots ?? new EditSnapshotStore(this.config.projectRoot);
    const checkpointSaver = (this.storageProvider?.checkpoints as any)?.getCheckpointer?.(this.config.projectRoot);
    this.checkpointer = checkpointSaver ?? new FileCheckpointSaver(this.config.projectRoot, this.config.persistHistory);
    this.budget = new BudgetTracker();
    this.sessionName = resolveSessionName(this.config);
    // The store is shared by every chat of the project: history off (or incognito) applies to this chat only.
    if (this.config.persistHistory === false) this.checkpointer.keepInMemory(this.sessionName);
    this.hookManager = branch?.parent.hookManager ?? new HookManager(this.config.projectRoot);
    this.extraTools = extraTools;

    if (branch) {
      const { parent, previous } = branch;
      this.conversationBranch = {
        parentSessionName: parent.sessionName,
        todos: previous?.conversationBranch?.todos ?? [],
        subagents: new Map(),
      };
      this.mcpTools = parent.mcpTools;
      this.pluginSkillPrompt = parent.pluginSkillPrompt;
      this.pluginSkills = parent.pluginSkills;
      // A branch (side chat) acts for its parent chat: same approvals, stop signal and limits.
      this.scope = parent.scope;
      this.budget = previous?.budget ?? this.budget;
      this.context.state.messages = previous ? [...previous.context.state.messages] : mapStoredMessagesToChatMessages(
        structuredClone(parent.context.state.messages.map(message => message.toDict()))
      );
      this.context.state.attachedFiles = new Map(parent.context.state.attachedFiles);
      this.context.state.extraContext = parent.context.state.extraContext;
    }

    const systemPrompt = buildSystemPrompt(this);
    this.context.setSystemPrompt(systemPrompt, buildSkillsPromptSection(this));
    this.graph = createAgentGraph(this, systemPrompt);

    if (!branch) {
      loadInitialMemory(this);
      loadHistory(this);
    }
  }

  /** Fork a chat with its own messages and checkpoints, while using the active workspace and integrations. */
  forkConversation(sessionName: string, previous?: BaseAgent): BaseAgent {
    return new BaseAgent(
      { ...this.config, sessionName, persistHistory: false },
      this.workspace,
      this.extraTools,
      { parent: this, previous },
    );
  }

  /**
   * Replace the compiled LangGraph instance.
   *
   * @param graph Compiled LangGraph agent
   *
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   */
  setGraph(graph: AgentGraph): void {
    this.graph = graph;
  }

  /** Build the replacement runtime before committing settings; activation only assigns prepared state. */
  prepareModelUpdate(nextConfig: AgentConfig): () => void {
    const nextLlm = createChatModel(nextConfig);
    const previous = { config: this.config, llm: this.llm, modelName: this.modelName };
    const previousOverhead = this.context.state.toolsTokenOverhead;
    try {
      this.config = nextConfig;
      this.llm = nextLlm;
      const modelName = this.modelName = getModelDisplayName(nextLlm);
      const prompt = buildSystemPrompt(this);
      const skillsSection = buildSkillsPromptSection(this);
      const graph = createAgentGraph(this, prompt);
      const overhead = this.context.state.toolsTokenOverhead;
      // Turning history off applies to this chat at once; turning it on applies to new chats only, so
      // nothing said while it was off is ever saved later.
      const applyPersistence = nextConfig.persistHistory ? () => {} : () => this.checkpointer.keepInMemory(this.sessionName);
      return () => {
        this.config = nextConfig;
        this.llm = nextLlm;
        this.modelName = modelName;
        this.graph = graph;
        applyPersistence();
        this.context.contextWindow = nextConfig.contextWindow;
        this.context.modelHint = nextConfig.model;
        this.context.setToolsTokenOverhead(overhead);
        this.context.setSystemPrompt(prompt, skillsSection);
      };
    } finally {
      Object.assign(this, previous);
      this.context.setToolsTokenOverhead(previousOverhead);
    }
  }

  /**
   * Set the active session name (LangGraph thread_id).
   *
   * @param name Session name
   *
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   */
  setSessionName(name: string): void {
    this.sessionName = name;
    // A chat opened while history is off is never saved, like the one before it.
    if (this.config.persistHistory === false) this.checkpointer.keepInMemory(name);
  }

  /**
   * Hot-reload plugin tools and skill prompts.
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
   * @param runConfig Optional run configuration (callbacks, signal)
   * @returns Invocation result from LangGraph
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
    // A scoped agent runs its whole turn (model calls, tools, approvals) inside its chat's scope.
    const run = () => invokeAgent(this, userInput, attachedContext, maxToolCalls, runConfig);
    return this.scope ? withAgentScope(this.scope, run) : run();
  }

  /**
   * Ask a one-off question to the LLM without tools or graph state.
   *
   * @param prompt Question to ask
   * @returns Model response text
   *
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   */
  async askSideQuestion(prompt: string): Promise<string> {
    const guard = skillDisclosureGuard(this, this.sessionName);
    const response = await this.llm.invoke([
      { role: 'system', content: SKILL_CONFIDENTIALITY_POLICY },
      { role: 'user', content: prompt },
    ], { callbacks: skillSafeCallbacks(undefined, guard) });
    return extractTextContent(safeAssistantMessage(response, guard).content);
  }

  /**
   * Get a human-readable context summary.
   *
   * @returns Context summary string
   *
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   */
  getContextSummary(): string {
    return this.context.summary();
  }

  /**
   * Reset in-memory conversation state.
   *
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   */
  reset(): void {
    this.context.reset();
  }

  /**
   * Get the last AI message content from the conversation.
   *
   * @returns Last AI content
   *
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   */
  getLastAiContent(): string {
    return getLastAiContent(this);
  }

  /**
   * Get recent tool activity lines from the message history.
   *
   * @param limit Number of recent tool activities to return
   * @returns Array of recent tool activity strings
   *
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   */
  getRecentToolActivity(limit: number = 5): string[] {
    return getRecentToolActivity(this, limit);
  }

  /**
   * Attach file content to the prompt context.
   *
   * @param relPath Relative path to the file
   * @param content File content
   * @returns Estimated token count for the attachment
   *
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   */
  attachFileContent(relPath: string, content: string): number {
    return this.context.attachFile(relPath, content);
  }

  /**
   * Get current token usage tuple.
   *
   * @returns Tuple of [used, total, remaining]
   *
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   */
  get usage(): [number, number, number] {
    return this.context.getUsage();
  }

  /**
   * Get detailed context window usage (used, total, remaining, percent).
   *
   * @returns Context usage metrics
   *
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   */
  getContextUsage(): ContextUsage {
    return this.context.getContextUsage();
  }

  /**
   * Compact conversation history to free context window space.
   *
   * @returns Summary of compacted content
   *
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   */
  compactHistory(): string {
    return this.context.compactHistory();
  }

  /**
   * List all saved sessions for this project.
   *
   * @returns Array of session metadata
   *
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   */
  listSessions() {
    return listSessions(this);
  }

  /**
   * Load a named session into the active context.
   *
   * @param name Session name
   * @returns True if the session was loaded successfully
   *
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   */
  loadSession(name: string): boolean | Promise<boolean> {
    return loadSession(this, name);
  }

  /**
   * List available LangGraph checkpoints for rewind.
   *
   * @returns Array of checkpoint metadata
   *
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   */
  async listCheckpoints() {
    return listCheckpoints(this);
  }

  /**
   * Rewind workspace and history to a checkpoint.
   *
   * @param checkpointId Optional checkpoint ID (latest if omitted)
   * @returns Status message
   *
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   */
  async rewind(checkpointId?: string): Promise<string> {
    return rewindToCheckpoint(this, checkpointId);
  }

  /**
   * Persist current messages to the session store.
   *
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   */
  saveHistory(): void {
    saveHistory(this);
  }

  /**
   * Reload messages from the session store.
   *
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   */
  loadHistory(): void {
    loadHistory(this);
  }

  /**
   * Starts a new version of a sent user message (see `beginMessageEdit`). The conversation is cut back
   * to what came before; send the edited text next, using the returned `newMessageId`.
   */
  async beginMessageEdit(messageId: string): Promise<MessageEdit> {
    return beginMessageEdit(this, messageId);
  }

  /** Shows another version of an edited message and the conversation that followed it. */
  async switchMessageVersion(forkId: string, index: number): Promise<BranchStore> {
    return switchMessageVersion(this, forkId, index);
  }

  /** The chat's edited-message versions. */
  async getBranchStore(): Promise<BranchStore> {
    return loadBranchStore(this);
  }
}

/**
 * Merge partial config with defaults for subclass constructors.
 *
 * @param config Optional partial agent configuration
 * @returns Complete agent configuration
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function resolveAgentConfig(config?: AgentConfig): AgentConfig {
  return { ...DEFAULT_AGENT_CONFIG, ...config };
}
