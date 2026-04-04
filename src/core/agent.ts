import { SystemMessage, BaseMessage, HumanMessage, AIMessage, ToolMessage } from '@langchain/core/messages';
import { createReactAgent } from '@langchain/langgraph/prebuilt';
import { Workspace } from './workspace.js';
import { AgentConfig } from './config.js';
import { ContextManager } from './context.js';
import { createChatModel, getModelDisplayName } from '../llm/factory.js';
import { ALL_TOOLS, configureTools } from '../tools/index.js';
import { loadProjectMemory } from '../tools/memoryTools.js';
import * as path from 'path';
import * as fs from 'fs';

export class CodingAgent {
  config: AgentConfig;
  workspace: Workspace;
  llm: any;
  modelName: string;
  context: ContextManager;
  graph: any;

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
    };
    
    this.workspace = workspace || new Workspace(this.config.projectRoot, this.config.respectGitignore);

    // Bind workspace to tools
    configureTools(this.workspace);

    this.llm = createChatModel(this.config);
    this.modelName = getModelDisplayName(this.llm);

    this.context = new ContextManager(this.config.contextWindow, this.config.model);

    // Build the LangGraph agent
    const systemPrompt = this.buildSystemPrompt();
    this.context.setSystemPrompt(systemPrompt);

    // createReactAgent expects tools + model + messageModifier (prompt equivalent in JS)
    this.graph = createReactAgent({
      llm: this.llm,
      tools: ALL_TOOLS,
      messageModifier: systemPrompt,
    });

    // Automatically load memory
    this.loadInitialMemory();

    // Automatically load history
    this.loadHistory();
  }

  private buildSystemPrompt(): string {
    return (
      'You are AgentBuild, a highly capable coding and software engineering assistant running in a terminal.\n' +
      'You have full access to the current project via powerful tools.\n\n' +
      'Core principles:\n' +
      '1. Explore before editing — use list_files, text_search, filename_search, symbol_search, read_file, project_tree, git_diff.\n' +
      '2. Make the smallest correct change. Prefer edit_file or apply_search_replace over write_file.\n' +
      '3. When doing complex changes, call propose_edit first so the user sees a diff preview.\n' +
      '4. Respect .gitignore and never touch ignored paths unless explicitly asked.\n' +
      '5. Use git tools (git_status, git_diff, git_add, git_commit) to understand and record changes.\n' +
      '6. For searches, choose the right tool:\n' +
      '   - Local codebase: text_search, symbol_search, filename_search, glob_find\n' +
      '   - External knowledge: web_search (uses cheap DuckDuckGo by default)\n' +
      '7. If a command may be destructive, the UI will usually confirm — be clear about intent.\n\n' +
      'Available tools include: full file system + git, multiple local search adapters, web search (pluggable), ' +
      'precise editing, shell, and project memory (AGENT.md style).\n'
    );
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
    maxToolCalls: number = 25,
    runConfig?: any
  ): Promise<any> {
    const messages: any[] = [];

    // Inject fresh context block
    let contextBlock = this.context.getContextForPrompt();
    if (attachedContext) {
      contextBlock = (contextBlock + '\n\n' + attachedContext).trim();
    }

    if (contextBlock) {
      messages.push(new SystemMessage({ content: `Current project context:\n${contextBlock}` }));
    }

    // Include history
    messages.push(...this.context.state.messages);

    // New user input
    messages.push({ role: 'user', content: userInput });

    // Invoke graph
    const config = runConfig || {};
    const recursionLimit = maxToolCalls + 10;
    
    const result = await this.graph.invoke(
      { messages },
      { recursionLimit, ...config }
    );

    // Sync messages back to context
    const newMessages = result.messages || [];
    this.context.state.messages = newMessages;

    return result;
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

  saveHistory(): void {
    const historyDir = path.join(this.config.projectRoot, '.agentbuild');
    if (!fs.existsSync(historyDir)) {
      try {
        fs.mkdirSync(historyDir, { recursive: true });
      } catch (e) {
        return;
      }
    }

    const historyFile = path.join(historyDir, 'chat_history.json');
    const serialized = this.context.state.messages.map(m => ({
      type: m.getType(),
      content: m.content,
      name: (m as any).name,
      tool_calls: (m as any).tool_calls,
      tool_call_id: (m as any).tool_call_id,
      additional_kwargs: m.additional_kwargs
    }));

    try {
      fs.writeFileSync(historyFile, JSON.stringify(serialized, null, 2), { encoding: 'utf-8' });
    } catch (e) {
      // ignore
    }
  }

  loadHistory(): void {
    const historyFile = path.join(this.config.projectRoot, '.agentbuild', 'chat_history.json');
    if (!fs.existsSync(historyFile)) return;

    try {
      const raw = fs.readFileSync(historyFile, { encoding: 'utf-8' });
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return;

      const restored: BaseMessage[] = parsed.map(item => {
        const fields = {
          content: item.content,
          name: item.name,
          additional_kwargs: item.additional_kwargs
        };

        switch (item.type) {
          case 'human':
            return new HumanMessage(fields);
          case 'ai':
            const aiMsg = new AIMessage(fields);
            if (item.tool_calls) {
              aiMsg.tool_calls = item.tool_calls;
            }
            return aiMsg;
          case 'tool':
            return new ToolMessage({
              ...fields,
              tool_call_id: item.tool_call_id || ''
            });
          case 'system':
            return new SystemMessage(fields);
          default:
            return new SystemMessage(fields);
        }
      });

      this.context.state.messages = restored;
    } catch (e) {
      // ignore
    }
  }
}
