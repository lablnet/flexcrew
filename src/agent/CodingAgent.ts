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
  private editSnapshots: EditSnapshotStore;
  private checkpointer: FileCheckpointSaver;
  budget: BudgetTracker;
  sessionName: string;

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

    this.workspace = workspace || new Workspace(this.config.projectRoot, this.config.respectGitignore);

    configureTools(this.workspace);
    setParentAgent(this);

    this.llm = createChatModel(this.config);
    this.modelName = getModelDisplayName(this.llm);

    this.context = new ContextManager(this.config.contextWindow, this.config.model);
    this.sessionStore = new SessionStore(this.config.projectRoot);
    this.editSnapshots = new EditSnapshotStore(this.config.projectRoot);
    this.checkpointer = new FileCheckpointSaver(this.config.projectRoot);
    this.budget = new BudgetTracker();
    this.sessionName = resolveSessionName(this.config);

    const systemPrompt = this.buildSystemPrompt();
    this.context.setSystemPrompt(systemPrompt);

    const hookManager = new HookManager(this.config.projectRoot);
    const tools = [
      ...getAllTools(this.config.allowedTools, this.config.disallowedTools),
      ...extraTools,
    ];
    const wrappedTools = tools.map(originalTool => {
      const wrapped = Object.create(originalTool);
      wrapped.invoke = async (args: any, config: any) => {
        if (EDIT_TOOLS.includes(originalTool.name)) {
          const filePath = args.path || '';
          const graphCheckpointId = await this.currentGraphCheckpointId();
          this.editSnapshots.capture(
            `${originalTool.name}: ${filePath}`,
            filePath,
            this.workspace,
            graphCheckpointId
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

        if (EDIT_TOOLS.includes(originalTool.name)) {
          hookManager.triggerPostEdit(args.path || '');
        }
        return res;
      };
      wrapped.call = wrapped.invoke;
      return wrapped;
    });

    this.graph = createReactAgent({
      llm: this.llm,
      tools: wrappedTools,
      messageModifier: systemPrompt,
      checkpointer: this.checkpointer,
    });

    this.loadInitialMemory();
    this.loadHistory();
  }

  private buildSystemPrompt(): string {
    const parts = [getSystemPrompt()];
    const skills = loadSkillPrompt(this.config.projectRoot);
    if (skills) parts.push(skills);
    if (this.config.appendSystemPrompt) parts.push(this.config.appendSystemPrompt);
    return parts.join('\n\n');
  }

  private graphConfig(checkpointId?: string) {
    return {
      configurable: {
        thread_id: this.sessionName,
        ...(checkpointId ? { checkpoint_id: checkpointId } : {}),
      },
    };
  }

  private async currentGraphCheckpointId(): Promise<string | undefined> {
    try {
      const snap = await this.graph.getState(this.graphConfig());
      return snap.config?.configurable?.checkpoint_id as string | undefined;
    } catch {
      return undefined;
    }
  }

  private loadInitialMemory(): void {
    const mem = loadProjectMemory(this.workspace);
    if (mem) {
      this.context.state.extraContext = mem;
      for (const name of ['AGENT.md', 'CLAUDE.md', 'AGENTS.md']) {
        const p = this.workspace.resolve(name);
        if (fs.existsSync(p)) {
          try {
            const content = fs.readFileSync(p, { encoding: 'utf-8' });
            this.context.attachFile(name, content.slice(0, 15000));
          } catch {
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
      {
        recursionLimit,
        ...this.graphConfig(),
        ...runConfig,
      }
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

  async listCheckpoints() {
    const graphPoints = await this.checkpointer.listSnapshots(this.sessionName, 20);
    const filePoints = this.editSnapshots.list();
    const merged = new Map<string, { id: string; label: string; createdAt: string; fileCount: number }>();

    for (const cp of graphPoints) {
      merged.set(cp.id, {
        id: cp.id,
        label: cp.label,
        createdAt: cp.createdAt,
        fileCount: 0,
      });
    }
    for (const snap of filePoints) {
      const existing = merged.get(snap.id);
      if (existing) {
        existing.fileCount = snap.fileCount;
        existing.label = snap.label || existing.label;
      } else {
        merged.set(snap.id, snap);
      }
    }

    return [...merged.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async rewind(checkpointId?: string): Promise<string> {
    let targetId = checkpointId;

    if (!targetId) {
      const history = await this.checkpointer.listSnapshots(this.sessionName, 2);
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

    const fileSnapshot = this.editSnapshots.load(targetId);
    if (fileSnapshot) {
      this.editSnapshots.applyRestore(fileSnapshot, this.workspace);
    }

    this.saveHistory();
    const label = fileSnapshot?.label || targetId;
    const createdAt = fileSnapshot?.createdAt || '';
    return `Restored LangGraph checkpoint [${label}]${createdAt ? ` from ${createdAt}` : ''}`;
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