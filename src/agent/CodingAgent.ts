import { SystemMessage, BaseMessage } from '@langchain/core/messages';
import { createReactAgent } from '@langchain/langgraph/prebuilt';
import { StructuredTool } from '@langchain/core/tools';
import { getSystemPrompt } from '../prompts/index.js';
import { Workspace } from '../workspace/Workspace.js';
import { AgentConfig } from '../types/core.js';
import { ContextManager } from '../context/manager.js';
import { createChatModel, getModelDisplayName } from '../llm/factory.js';
import { getAllTools, configureTools } from '../tools/registry.js';
import { BudgetTracker } from '../services/budget.js';
import { isRunAborted } from '../services/interrupt.js';
import { estimateTokens } from '../utils/tokens.js';
import { loadProjectMemory } from '../tools/memory/index.js';
import { setParentAgent } from '../tools/subagent/index.js';
import { HookManager } from './hooks.js';
import { SessionStore } from '../services/sessionStore.js';
import { EditSnapshotStore } from '../services/editSnapshotStore.js';
import { FileCheckpointSaver } from '../services/fileCheckpointer.js';
import { loadSkillPrompt } from '../services/skillLoader.js';
import { PluginManager } from '../plugins/PluginManager.js';
import { McpManager } from '../services/mcpManager.js';
import { resolveSessionName } from '../services/sessionResolver.js';
import { deserializeMessages } from '../services/messageSerializer.js';
import * as path from 'path';
import * as fs from 'fs';

const EDIT_TOOLS = ['write_file', 'edit_file', 'apply_proposed_edit', 'apply_search_replace'];


/**
 * Main agent class that handles the lifecycle of an agent.
 */
export class CodingAgent {
  config: AgentConfig;
  workspace: Workspace;
  llm: any;
  modelName: string;
  context: ContextManager;
  graph: any;
  private sessionStore: SessionStore;
  private editSnapshots: EditSnapshotStore;
  private checkpointer: FileCheckpointSaver;
  private hookManager: HookManager;
  private extraTools: StructuredTool[] = [];
  private mcpTools: StructuredTool[] = [];
  private pluginSkillPrompt = '';
  budget: BudgetTracker;
  sessionName: string;

  /**
   * Creates a new CodingAgent.
   *
   * @param config Agent configuration. If not provided, uses defaults.
   * @param workspace Workspace for file operations. If not provided, creates a new one.
   * @param extraTools Additional tools to register with the agent.
   */
  constructor(config?: AgentConfig, workspace?: Workspace, extraTools: StructuredTool[] = []) {
    this.config = config || {
      model: 'anthropic:claude-3-5-sonnet-20241022',
      temperature: 0.2,
      projectRoot: process.cwd(),
      contextWindow: 128000,
      autoApproveEdits: false,
      autoApproveShell: false,
      respectGitignore: true,
      maxFileReadLines: 2000,
      stream: true,
      showTokenUsage: true,
      persistHistory: false,
      headless: false,
      theme: 'classic',
    };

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
    const systemPrompt = this.buildSystemPrompt();

    // Set system prompt
    this.context.setSystemPrompt(systemPrompt);

    // Create graph
    this.graph = this.createGraph(systemPrompt);

    // Load initial memory
    this.loadInitialMemory();
    // Load history
    this.loadHistory();
  }

  /**
   * Hot-reload plugin tools and skill prompts without restarting the TUI.
   * Called by PluginHost on startup and via /reload-plugins.
   *
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   * @param manager Plugin manager with freshly loaded extensions
   */
  applyExtensions(manager: PluginManager): void {
    this.pluginSkillPrompt = manager.getSkillPrompt();
    this.extraTools = manager.getTools();

    // Rebuild system prompt with updated plugin skills
    const systemPrompt = this.buildSystemPrompt();
    this.context.setSystemPrompt(systemPrompt);

    // Rebuild graph with updated plugin tools
    this.graph = this.createGraph(systemPrompt);
  }

  /**
   * Hot-reload MCP tools discovered from configured servers.
   * Called by McpHost on startup and via /reload-mcp.
   *
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   * @param manager MCP manager with active connections
   */
  applyMcpTools(manager: McpManager): void {
    this.mcpTools = manager.getTools();
    const systemPrompt = this.buildSystemPrompt();
    this.context.setSystemPrompt(systemPrompt);
    this.graph = this.createGraph(systemPrompt);
  }

  /**
   * Create the LangGraph react agent with wrapped tools.
   *
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   * @param systemPrompt System prompt for the agent
   * @returns Compiled LangGraph agent
   */
  private createGraph(systemPrompt: string): any {
    // Get all tools
    const tools = [
      ...getAllTools(this.config.allowedTools, this.config.disallowedTools),
      ...this.extraTools,
      ...this.mcpTools,
    ];

    // Wrap tools to add additional functionality
    const wrappedTools = tools.map(originalTool => {
      // Create a new object that inherits from the original tool
      const wrapped = Object.create(originalTool);
      // Wrap the invoke method
      wrapped.invoke = async (args: any, config: any) => {
        // If the tool is an edit tool, capture a snapshot before invoking
        if (EDIT_TOOLS.includes(originalTool.name)) {
          // Get file path from args
          const filePath = args.path || '';
          // Get current graph checkpoint ID
          const graphCheckpointId = await this.currentGraphCheckpointId();
          // Capture a snapshot
          this.editSnapshots.capture(
            `${originalTool.name}: ${filePath}`,
            filePath,
            this.workspace,
            graphCheckpointId
          );
        }

        // Trigger pre-tool hook
        this.hookManager.triggerPreTool(originalTool.name, JSON.stringify(args));
        const res = await (originalTool as any).invoke(args, config);

        // Convert response to string
        let resStr = '';
        if (res && typeof res === 'object') {
          resStr = JSON.stringify(res);
        } else {
          resStr = String(res);
        }
        // Trigger post-tool hook
        this.hookManager.triggerPostTool(originalTool.name, resStr);

        // If the tool is an edit tool, trigger post-edit hook
        if (EDIT_TOOLS.includes(originalTool.name)) {
          this.hookManager.triggerPostEdit(args.path || '');
        }
        return res;
      };
      // Alias the call method to invoke
      wrapped.call = wrapped.invoke;
      return wrapped;
    });

    // Create graph
    return createReactAgent({
      llm: this.llm,
      tools: wrappedTools,
      messageModifier: systemPrompt,
      checkpointer: this.checkpointer,
    });
  }

  /**
   * Build system prompt for the agent.
   * 
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   * @returns Chat model
   */
  private buildSystemPrompt(): string {
    // Get base system prompt
    const parts = [getSystemPrompt()];
    // Load skills
    const skills = loadSkillPrompt(this.config.projectRoot);
    if (skills) parts.push(skills);
    // Load plugin skills (hot-reloaded via /reload-plugins)
    if (this.pluginSkillPrompt) parts.push(this.pluginSkillPrompt);
    // Append custom system prompt if provided
    if (this.config.appendSystemPrompt) parts.push(this.config.appendSystemPrompt);
    // Join all parts
    return parts.join('\n\n');
  }

  /**
   * Build graph config for the given checkpoint ID.
   * 
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   * @param checkpointId Optional checkpoint ID
   * @returns Graph config
   */
  private graphConfig(checkpointId?: string) {
    return {
      configurable: {
        thread_id: this.sessionName,
        // Add checkpoint ID if provided
        ...(checkpointId ? { checkpoint_id: checkpointId } : {}),
      },
    };
  }

  /**
   * Get current graph checkpoint ID.
   * 
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   * @returns Current graph checkpoint ID
   */
  private async currentGraphCheckpointId(): Promise<string | undefined> {
    try {
      const snap = await this.graph.getState(this.graphConfig());
      return snap.config?.configurable?.checkpoint_id as string | undefined;
    } catch {
      return undefined;
    }
  }

  /**
   * Load initial memory from project.
   * 
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   */
  private loadInitialMemory(): void {
    // Load project memory
    const mem = loadProjectMemory(this.workspace);
    if (mem) {
      // Attach memory to context
      this.context.state.extraContext = mem;
      // Load AGENT.md, CLAUDE.md, AGENTS.md if exists
      for (const name of ['AGENT.md', 'CLAUDE.md', 'AGENTS.md']) {
        const p = this.workspace.resolve(name);
        if (fs.existsSync(p)) {
          try {
            // Read file content
            const content = fs.readFileSync(p, { encoding: 'utf-8' });
            // Attach file to context
            this.context.attachFile(name, content.slice(0, 15000));
          } catch {
            // Ignore errors
          }
          break;
        }
      }
    }
  }

  /**
   * Invoke the agent with the given input.
   * 
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   * @param userInput Input to the agent
   * @param attachedContext Optional attached context
   * @param maxToolCalls Optional maximum number of tool calls
   * @param runConfig Optional run configuration
   * @returns Invocation result
   */
  async invoke(
    userInput: string,
    attachedContext?: string,
    maxToolCalls?: number,
    runConfig?: any
  ): Promise<any> {
    // Check if budget is over limit
    if (this.config.maxBudgetUsd && this.budget.isOverBudget(this.config.maxBudgetUsd)) {
      throw new Error(`Budget limit reached: ${this.budget.summary()}`);
    }

    // Check if run is aborted
    const signal = runConfig?.signal as AbortSignal | undefined;
    if (isRunAborted(signal)) {
      throw new Error('Interrupted');
    }

    // Build messages
    const messages: any[] = [];
    let contextBlock = this.context.getContextForPrompt();
    if (attachedContext) {
      // Append attached context to context block
      contextBlock = (contextBlock + '\n\n' + attachedContext).trim();
    }

    // Add context block to messages if provided
    if (contextBlock) {
      messages.push(new SystemMessage({ content: `Current project context:\n${contextBlock}` }));
    }

    // Add previous messages to messages
    messages.push(...this.context.state.messages);
    // Add user input to messages
    messages.push({ role: 'user', content: userInput });

    // Set recursion limit
    const limit = maxToolCalls ?? this.config.maxTurns ?? 25;
    const recursionLimit = limit + 10;

    // Invoke the graph
    const result = await this.graph.invoke(
      { messages },
      {
        recursionLimit,
        ...this.graphConfig(),
        ...runConfig,
      }
    );

    const newMessages = result.messages || [];
    this.context.state.messages = newMessages;

    // Estimate tokens usage for this run
    const inputEst = estimateTokens(userInput, this.config.model);
    const outputEst = estimateTokens(this.getLastAiContent(), this.config.model);
    this.budget.addEstimate(inputEst, outputEst, this.config.model);

    return result;
  }

  /**
   * Ask a side question to the agent.
   * 
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   * @param prompt Question to ask
   * @returns Answer to the question
   */
  async askSideQuestion(prompt: string): Promise<string> {
    const response = await this.llm.invoke([{ role: 'user', content: prompt }]);
    const content = response.content;
    return typeof content === 'string' ? content : JSON.stringify(content);
  }

  /**
    * Get context summary.
   * 
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   * @returns Context summary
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
    const messages = this.context.state.messages;
    // Loop backwards to find the last AI content
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m.getType() === 'ai') {
        const content = m.content;
        if (Array.isArray(content)) {
          return content.map(c => typeof c === 'string' ? c : JSON.stringify(c)).join('\n');
        }
        return typeof content === 'string' ? content : JSON.stringify(content);
      }
    }
    return '';
  }

  /**
   * Get recent tool activity.
   * 
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   * @param limit Number of recent tool activities to get
   * @returns Array of recent tool activities
   */
  getRecentToolActivity(limit: number = 5): string[] {
    // Initialize output array
    const out: string[] = [];
    // Get last 10 messages
    const messages = this.context.state.messages;
    const start = Math.max(0, messages.length - 10);
    // Loop backwards to find the last tool activity
    for (let i = start; i < messages.length; i++) {
      const m = messages[i];
      if (m.getType() === 'tool') {
        const name = (m as any).name || 'tool';
        let content = String(m.content);
        if (content.length > 2000) {
          content = content.slice(0, 2000) + '\n... [truncated]';
        }
        out.push(`${name}: ${content}`);
      }
    }
    return out.slice(-limit);
  }

  /**
   * Attach file content to the context.
   * 
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   * @param relPath Relative path to the file
   * @param content File content
   * @returns Token count
   */
  attachFileContent(relPath: string, content: string): number {
    return this.context.attachFile(relPath, content);
  }

  /**
   * Get current usage.
   * 
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   * @returns Tuple of [token count, cost, budget remaining]
   */
  get usage(): [number, number, number] {
    return this.context.getUsage();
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
    return this.sessionStore.list();
  }

  /**
   * Load session.
   * 
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   * @param name Session name
   * @returns Boolean indicating success
   */
  loadSession(name: string): boolean {
    const messages = this.sessionStore.load(name);
    if (!messages) return false;
    this.context.state.messages = messages;
    this.sessionName = name;
    this.config.sessionName = name;
    return true;
  }

  /**
   * List checkpoints.
   * 
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   * @returns Array of checkpoints
   */
  async listCheckpoints() {
    // Get last 20 graph checkpoints
    const graphPoints = await this.checkpointer.listSnapshots(this.sessionName, 20);
    // Get last 20 edit checkpoints
    const filePoints = this.editSnapshots.list();
    // Merge graph and file checkpoints
    const merged = new Map<string, { id: string; label: string; createdAt: string; fileCount: number }>();
    // Add graph checkpoints to merged
    for (const cp of graphPoints) {
      merged.set(cp.id, {
        id: cp.id,
        label: cp.label,
        createdAt: cp.createdAt,
        fileCount: 0,
      });
    }
    // Add file checkpoints to merged
    for (const snap of filePoints) {
      const existing = merged.get(snap.id);
      if (existing) {
        existing.fileCount = snap.fileCount;
        existing.label = snap.label || existing.label;
      } else {
        merged.set(snap.id, snap);
      }
    }

    // Sort merged checkpoints by creation time
    return [...merged.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  /**
   * Rewind to a checkpoint.
   * 
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   * @param checkpointId Checkpoint ID
   * @returns Message indicating success or failure
   */
  async rewind(checkpointId?: string): Promise<string> {
    let targetId = checkpointId;

    // Get target checkpoint ID if not provided
    if (!targetId) {
      const history = await this.checkpointer.listSnapshots(this.sessionName, 2);
      // If no graph checkpoints, try file checkpoints
      if (history.length < 2) {
        const fileOnly = this.editSnapshots.list()[0];
        if (!fileOnly) {
          return 'No checkpoints available. Checkpoints are created during agent steps and before file edits.';
        }
        targetId = fileOnly.id;
      } else {
        targetId = history[1]?.id;
      }
    }

    if (!targetId) {
      return 'No checkpoints available.';
    }

    try {
      // Load graph checkpoint
      const snapshot = await this.graph.getState(this.graphConfig(targetId));
      if (snapshot?.values?.messages) {
        this.context.state.messages = snapshot.values.messages;
        await this.graph.updateState(
          this.graphConfig(),
          { messages: snapshot.values.messages }
        );
      }
    } catch {
      // fall back to session-only restore below
    }

    // Load file checkpoint
    const fileSnapshot = this.editSnapshots.load(targetId);
    if (fileSnapshot) {
      this.editSnapshots.applyRestore(fileSnapshot, this.workspace);
    }

    // Save history
    this.saveHistory();
    const label = fileSnapshot?.label || targetId;
    const createdAt = fileSnapshot?.createdAt || '';
    return `Restored LangGraph checkpoint [${label}]${createdAt ? ` from ${createdAt}` : ''}`;
  }

  /**
   * Save history.
   * 
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   */
  saveHistory(): void {
    if (!this.config.persistHistory) return;
    this.sessionStore.save(this.sessionName, this.context.state.messages);
  }

  /**
   * Load history.
   * 
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   */
  loadHistory(): void {
    if (!this.config.persistHistory) return;

    let messages = this.sessionStore.load(this.sessionName);
    if (!messages) {
      messages = this.migrateLegacyHistory();
    }
    if (messages) {
      this.context.state.messages = messages;
    }
  }

  /**
   * Migrate legacy history.
   * 
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   * @returns Array of messages
   */
  private migrateLegacyHistory(): BaseMessage[] | null {
    // Check if legacy history exists
    const legacyPath = path.join(this.config.projectRoot, '.agentbuild', 'chat_history.json');
    if (!fs.existsSync(legacyPath)) return null;

    try {
      // Read legacy history
      const raw = fs.readFileSync(legacyPath, { encoding: 'utf-8' });
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return null;
      const messages = deserializeMessages(parsed);
      this.sessionStore.save(this.sessionName, messages);
      return messages;
    } catch {
      return null;
    }
  }
}
