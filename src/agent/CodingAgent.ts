import { SystemMessage, BaseMessage, HumanMessage, AIMessage, ToolMessage } from '@langchain/core/messages';
import { createReactAgent } from '@langchain/langgraph/prebuilt';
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
import { CheckpointStore } from '../services/checkpointStore.js';
import { resolveSessionName } from '../services/sessionResolver.js';
import { deserializeMessages } from '../services/messageSerializer.js';
import * as path from 'path';
import * as fs from 'fs';

const EDIT_TOOLS = ['write_file', 'edit_file', 'apply_proposed_edit', 'apply_search_replace'];

export class CodingAgent {
  config: AgentConfig;
  workspace: Workspace;
  llm: any;
  modelName: string;
  context: ContextManager;
  graph: any;
  private sessionStore: SessionStore;
  private checkpointStore: CheckpointStore;
  budget: BudgetTracker;
  sessionName: string;

  constructor(config?: AgentConfig, workspace?: Workspace) {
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
    
    this.workspace = workspace || new Workspace(this.config.projectRoot, this.config.respectGitignore);

    // Bind workspace to tools
    configureTools(this.workspace);
    setParentAgent(this);

    this.llm = createChatModel(this.config);
    this.modelName = getModelDisplayName(this.llm);

    this.context = new ContextManager(this.config.contextWindow, this.config.model);
    this.sessionStore = new SessionStore(this.config.projectRoot);
    this.checkpointStore = new CheckpointStore(this.config.projectRoot);
    this.budget = new BudgetTracker();
    this.sessionName = resolveSessionName(this.config);

    // Build the LangGraph agent
    const systemPrompt = this.buildSystemPrompt();
    this.context.setSystemPrompt(systemPrompt);

    const hookManager = new HookManager(this.config.projectRoot);
    const tools = getAllTools(this.config.allowedTools, this.config.disallowedTools);
    const wrappedTools = tools.map(originalTool => {
      const wrapped = Object.create(originalTool);
      wrapped.invoke = async (args: any, config: any) => {
        if (EDIT_TOOLS.includes(originalTool.name)) {
          const filePath = args.path || '';
          this.checkpointStore.capture(
            `${originalTool.name}: ${filePath}`,
            this.context.state.messages,
            filePath,
            this.workspace
          );
        }

        hookManager.triggerPreTool(originalTool.name, JSON.stringify(args));
        const res = await (originalTool as any).invoke(args, config);
        
        let resStr = '';
        if (res && typeof res === 'object') {
          resStr = JSON.stringify(res);
        } else {
          resStr = String(res);
        }
        hookManager.triggerPostTool(originalTool.name, resStr);
        
        if (['write_file', 'edit_file', 'apply_proposed_edit', 'apply_search_replace'].includes(originalTool.name)) {
          hookManager.triggerPostEdit(args.path || '');
        }
        return res;
      };
      wrapped.call = wrapped.invoke;
      return wrapped;
    });

    // createReactAgent expects tools + model + messageModifier (prompt equivalent in JS)
    this.graph = createReactAgent({
      llm: this.llm,
      tools: wrappedTools,
      messageModifier: systemPrompt,
    });

    // Automatically load memory
    this.loadInitialMemory();

    // Automatically load history
    this.loadHistory();
  }

  private buildSystemPrompt(): string {
    const base = getSystemPrompt();
    if (this.config.appendSystemPrompt) {
      return `${base}\n\n${this.config.appendSystemPrompt}`;
    }
    return base;
  }

  private loadInitialMemory(): void {
    const mem = loadProjectMemory(this.workspace);
    if (mem) {
      this.context.state.extraContext = mem;
      // Search for the memory file and attach it
      for (const name of ['AGENT.md', 'CLAUDE.md', 'AGENTS.md']) {
        const p = this.workspace.resolve(name);
        if (fs.existsSync(p)) {
          try {
            const content = fs.readFileSync(p, { encoding: 'utf-8' });
            this.context.attachFile(name, content.slice(0, 15000));
          } catch (e) {
            // ignore
          }
          break;
        }
      }
    }
  }

  async invoke(
    userInput: string,
    attachedContext?: string,
    maxToolCalls?: number,
    runConfig?: any
  ): Promise<any> {
    if (this.config.maxBudgetUsd && this.budget.isOverBudget(this.config.maxBudgetUsd)) {
      throw new Error(`Budget limit reached: ${this.budget.summary()}`);
    }

    const signal = runConfig?.signal as AbortSignal | undefined;
    if (isRunAborted(signal)) {
      throw new Error('Interrupted');
    }

    const messages: any[] = [];
    let contextBlock = this.context.getContextForPrompt();
    if (attachedContext) {
      contextBlock = (contextBlock + '\n\n' + attachedContext).trim();
    }

    if (contextBlock) {
      messages.push(new SystemMessage({ content: `Current project context:\n${contextBlock}` }));
    }

    messages.push(...this.context.state.messages);
    messages.push({ role: 'user', content: userInput });

    const limit = maxToolCalls ?? this.config.maxTurns ?? 25;
    const recursionLimit = limit + 10;

    const result = await this.graph.invoke(
      { messages },
      { recursionLimit, ...runConfig }
    );

    const newMessages = result.messages || [];
    this.context.state.messages = newMessages;

    const inputEst = estimateTokens(userInput, this.config.model);
    const outputEst = estimateTokens(this.getLastAiContent(), this.config.model);
    this.budget.addEstimate(inputEst, outputEst, this.config.model);

    return result;
  }

  async askSideQuestion(prompt: string): Promise<string> {
    const response = await this.llm.invoke([{ role: 'user', content: prompt }]);
    const content = response.content;
    return typeof content === 'string' ? content : JSON.stringify(content);
  }

  getContextSummary(): string {
    return this.context.summary();
  }

  reset(): void {
    this.context.reset();
  }

  getLastAiContent(): string {
    const messages = this.context.state.messages;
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

  getRecentToolActivity(limit: number = 5): string[] {
    const out: string[] = [];
    const messages = this.context.state.messages;
    // Inspect last 10 messages
    const start = Math.max(0, messages.length - 10);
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

  attachFileContent(relPath: string, content: string): number {
    return this.context.attachFile(relPath, content);
  }

  get usage(): [number, number, number] {
    return this.context.getUsage();
  }

  compactHistory(): string {
    return this.context.compactHistory();
  }

  listSessions() {
    return this.sessionStore.list();
  }

  loadSession(name: string): boolean {
    const messages = this.sessionStore.load(name);
    if (!messages) return false;
    this.context.state.messages = messages;
    this.sessionName = name;
    this.config.sessionName = name;
    return true;
  }

  listCheckpoints() {
    return this.checkpointStore.list();
  }

  rewind(checkpointId?: string): string {
    const checkpoint = checkpointId
      ? this.checkpointStore.load(checkpointId)
      : this.checkpointStore.restoreLatest();

    if (!checkpoint) {
      return 'No checkpoints available. Checkpoints are created before file edits.';
    }

    this.context.state.messages = this.checkpointStore.applyRestore(checkpoint, this.workspace);
    this.saveHistory();
    return `Restored checkpoint [${checkpoint.label}] from ${checkpoint.createdAt}`;
  }

  saveHistory(): void {
    if (!this.config.persistHistory) return;
    this.sessionStore.save(this.sessionName, this.context.state.messages);
  }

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

  private migrateLegacyHistory(): BaseMessage[] | null {
    const legacyPath = path.join(this.config.projectRoot, '.agentbuild', 'chat_history.json');
    if (!fs.existsSync(legacyPath)) return null;

    try {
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
