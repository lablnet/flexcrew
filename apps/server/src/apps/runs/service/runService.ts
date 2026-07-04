import { randomUUID } from 'node:crypto';
import { AIMessage, HumanMessage, type BaseMessage } from '@langchain/core/messages';
import { ApiError } from '../../../core/errors/ApiError.js';
import type { AuthUser } from '../../../core/ports/auth.js';
import type { Database } from '../../../core/ports/database.js';
import { PROVIDER_IDS, type ModelFactory, type ProviderId } from '../../../core/ports/modelFactory.js';
import type { Sandbox } from '../../../core/ports/sandbox.js';
import type { Logger } from '../../../lib/logger/index.js';
import type { ChatService } from '../../chats/service/chatService.js';
import { DEFAULT_CHAT_TITLE } from '../../chats/service/chatService.js';
import type { StoredMessage } from '../../chats/model/chatModel.js';
import type { ProviderKeyService } from '../../provider-keys/service/providerKeyService.js';
import type { WorkspaceService } from '../../workspaces/service/workspaceService.js';
import { runAgentLoop, type AgentTool } from './agentLoop.js';
import type { ActiveRun, RunManager } from './runManager.js';
import { buildWorkspaceTools } from './workspaceTools.js';

export interface RunServiceDeps {
  db: Database;
  chats: ChatService;
  keys: ProviderKeyService;
  workspaces: WorkspaceService;
  models: ModelFactory;
  sandbox: Sandbox;
  manager: RunManager;
  logger: Logger;
  maxSteps: number;
}

/** Splits `provider:model` (model names may themselves contain colons, e.g. `ollama:llama3:8b`). */
export function parseModelId(id: string): { provider: ProviderId; model: string } {
  const index = id.indexOf(':');
  const provider = id.slice(0, index) as ProviderId;
  const model = id.slice(index + 1);
  if (index < 1 || !model || !PROVIDER_IDS.includes(provider)) throw ApiError.badRequest('Model must look like "provider:model"');
  return { provider, model };
}

const SYSTEM_PROMPT = `You are FlexCrew, a capable and concise AI assistant. Answer clearly, use Markdown where it helps, and say so when you are unsure.`;
const WORKSPACE_PROMPT = `\n\nA workspace (a private folder of files) is attached to this chat. Use the file tools to inspect and change it when the user asks about their files or wants work done there; do not guess at file contents. Paths are relative to the workspace root.`;

/** Turns a chat's stored messages into model history. Tool outputs are shown to users but not replayed. */
export function toModelHistory(messages: readonly StoredMessage[]): BaseMessage[] {
  const history: BaseMessage[] = [];
  for (const message of messages) {
    if (message.role === 'user') history.push(new HumanMessage(message.content));
    else if (message.role === 'assistant' && message.content.trim()) history.push(new AIMessage(message.content));
  }
  return history;
}

const titleFrom = (message: string): string => {
  const line = message.replace(/\s+/g, ' ').trim();
  return line.length > 60 ? `${line.slice(0, 57)}…` : line;
};

export class RunService {
  constructor(private readonly deps: RunServiceDeps) {}

  /**
   * Validates everything that can fail synchronously (ownership, model, key), stores the user's message,
   * and starts the run in the background. Failures after this point arrive as `error` events.
   */
  async start(user: AuthUser, chatId: string, input: { message: string; model?: string }): Promise<{ runId: string; userMessage: StoredMessage }> {
    const { chats, keys, models, manager, db } = this.deps;
    const chat = await chats.require(user.id, chatId);
    const modelId = input.model ?? chat.model;
    if (!modelId) throw ApiError.badRequest('Choose a model first');
    const { provider, model: modelName } = parseModelId(modelId);

    const credentials = await keys.resolve(user.id, provider);
    const chatModel = await models.create({ provider, model: modelName, ...credentials });

    const runId = randomUUID();
    const run = manager.register(runId, chatId, user.id);
    try {
      const history = toModelHistory(await chats.messages(user.id, chatId));
      const userMessage = await chats.addMessage(user.id, chatId, { role: 'user', kind: 'text', content: input.message });
      const patch = chat.model !== modelId ? { model: modelId } : {};
      const isFirst = chat.title === DEFAULT_CHAT_TITLE && history.length === 0;
      if (isFirst || Object.keys(patch).length) await chats.update(user.id, chatId, { ...patch, ...(isFirst ? { title: titleFrom(input.message) } : {}) });
      await db.query('insert into public.runs (id, chat_id, user_id) values ($1, $2, $3)', [runId, chatId, user.id]);

      if (isFirst) run.emit('title', { title: titleFrom(input.message) });
      this.execute(run, user, chat.workspaceId, modelId, chatModel, [...history, new HumanMessage(input.message)]).catch((error) => {
        // execute() reports its own failures; this only guards against a bug leaving the run (and process) in limbo.
        this.deps.logger.error({ err: error, runId: run.id }, 'run.crashed');
        run.emit('error', { message: 'The run failed unexpectedly' });
        manager.retire(run);
      });
      return { runId, userMessage };
    } catch (error) {
      run.emit('error', { message: 'Could not start the run' });
      manager.retire(run);
      throw error;
    }
  }

  private async execute(
    run: ActiveRun, user: AuthUser, workspaceId: string | null, modelId: string,
    chatModel: Awaited<ReturnType<ModelFactory['create']>>, history: BaseMessage[],
  ): Promise<void> {
    const { chats, workspaces, sandbox, manager, db, logger, maxSteps } = this.deps;
    const tools: AgentTool[] = workspaceId ? buildWorkspaceTools(workspaces, user.id, workspaceId, sandbox.enabled) : [];
    let status: 'completed' | 'failed' | 'cancelled' = 'completed';
    let failure: string | null = null;
    // Text streamed since the last persisted message; saved if the run stops midway.
    let buffer = '';

    // Hooks are synchronous, so database writes are chained to keep messages in the order they happened.
    let queue: Promise<unknown> = Promise.resolve();
    const persist = (message: Parameters<ChatService['addMessage']>[2]): void => {
      queue = queue
        .then(async () => run.emit('message', await chats.addMessage(user.id, run.chatId, message)))
        .catch((error) => logger.error({ err: error, runId: run.id }, 'run.persist_failed'));
    };

    try {
      const result = await runAgentLoop({
        model: chatModel,
        tools,
        system: SYSTEM_PROMPT + (workspaceId ? WORKSPACE_PROMPT : ''),
        history,
        signal: run.abort.signal,
        maxSteps,
        hooks: {
          onDelta: (text) => { buffer += text; run.emit('delta', { text }); },
          onInterimText: (text) => { buffer = ''; persist({ role: 'assistant', kind: 'markdown', content: text, model: modelId }); },
          onToolStart: (call) => persist({ role: 'activity', kind: 'text', content: call.label }),
          onToolEnd: (call) => persist({ role: 'tool', kind: 'output', content: call.content, label: call.label }),
        },
      });
      buffer = '';
      const text = result.exhausted
        ? `I stopped after ${maxSteps} steps without finishing. Ask me to continue and I will pick up from here.`
        : result.text || '(The model returned an empty reply.)';
      persist({ role: 'assistant', kind: 'markdown', content: text, model: modelId });
    } catch (error) {
      if (run.abort.signal.aborted) status = 'cancelled';
      else {
        status = 'failed';
        failure = error instanceof Error ? error.message : 'The run failed';
        logger.warn({ err: error, runId: run.id }, 'run.failed');
      }
      if (buffer.trim()) persist({ role: 'assistant', kind: 'markdown', content: buffer, model: modelId });
    }

    await queue;
    await db.query('update public.runs set status = $2, error = $3, finished_at = now() where id = $1', [run.id, status, failure])
      .catch((error) => logger.error({ err: error, runId: run.id }, 'run.finalize_failed'));
    if (status === 'failed') run.emit('error', { message: failure });
    else run.emit('done', { status });
    manager.retire(run);
  }
}
