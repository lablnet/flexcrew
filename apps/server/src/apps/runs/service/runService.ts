import { randomUUID } from 'node:crypto';
import { AIMessage, HumanMessage, type BaseMessage } from '@langchain/core/messages';
import { ApiError } from '../../../core/errors/ApiError.js';
import type { AuthUser } from '../../../core/ports/auth.js';
import type { Database } from '../../../core/ports/database.js';
import { PROVIDER_IDS, type ModelFactory, type ProviderId } from '../../../core/ports/modelFactory.js';
import type { Sandbox } from '../../../core/ports/sandbox.js';
import type { Logger } from '../../../lib/logger/index.js';
import type { AttachmentService } from '../../attachments/service/attachmentService.js';
import type { ChatService } from '../../chats/service/chatService.js';
import { DEFAULT_CHAT_TITLE } from '../../chats/service/chatService.js';
import { toWire, type StoredMessage } from '../../chats/model/chatModel.js';
import type { ProviderKeyService } from '../../provider-keys/service/providerKeyService.js';
import type { WorkspaceService } from '../../workspaces/service/workspaceService.js';
import { runAgentLoop, type AgentTool } from './agentLoop.js';
import { trimHistory } from './historyBudget.js';
import { activeRunForChat, countActiveForUser, failStaleForChat, finishRun, findRun, insertRun, readEvents, requestCancel, type RunRow } from '../model/runModel.js';
import type { ActiveRun, RunEvent, RunManager } from './runManager.js';
import type { RunEventPersister } from './runPersistence.js';
import { buildWorkspaceTools } from './workspaceTools.js';

export interface RunServiceDeps {
  db: Database;
  chats: ChatService;
  keys: ProviderKeyService;
  workspaces: WorkspaceService;
  attachments: AttachmentService;
  models: ModelFactory;
  sandbox: Sandbox;
  manager: RunManager;
  persister: RunEventPersister;
  maxConcurrentPerUser: number;
  logger: Logger;
  maxSteps: number;
  maxHistoryChars: number;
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
    if (message.role === 'user') history.push(new HumanMessage(withImageNotes(message.modelText ?? message.content, message)));
    else if (message.role === 'assistant' && message.content.trim()) history.push(new AIMessage(message.content));
  }
  return history;
}

/** Past images are not re-sent (they would be re-billed every turn); the model just learns they existed. */
function withImageNotes(text: string, message: StoredMessage): string {
  const images = message.attachments?.filter((attachment) => attachment.kind === 'image') ?? [];
  return images.length ? `${text}\n\n${images.map((image) => `[Earlier image attached: ${image.name}]`).join('\n')}` : text;
}

const MAX_INLINE_FILE_CHARS = 100_000;

/** What the model sees for a new message: text files inlined, images as image blocks. */
export function buildUserContent(text: string, files: ReadonlyArray<{ attachment: { name: string; kind: 'image' | 'file'; mime: string }; data: Buffer }>): { modelText: string; content: HumanMessage['content'] } {
  let modelText = text;
  const images: Array<{ type: 'image_url'; image_url: { url: string } }> = [];
  for (const { attachment, data } of files) {
    if (attachment.kind === 'image') images.push({ type: 'image_url', image_url: { url: `data:${attachment.mime};base64,${data.toString('base64')}` } });
    else {
      const body = data.toString('utf8');
      const clipped = body.length > MAX_INLINE_FILE_CHARS ? `${body.slice(0, MAX_INLINE_FILE_CHARS)}\n…[truncated]` : body;
      modelText += `${modelText ? '\n\n' : ''}--- Attached file: ${attachment.name} ---\n${clipped}\n--- end of ${attachment.name} ---`;
    }
  }
  if (!modelText && images.length) modelText = 'Please look at the attached image.';
  return { modelText, content: images.length ? [{ type: 'text', text: modelText }, ...images] : modelText };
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
  async start(user: AuthUser, chatId: string, input: { message: string; model?: string; editMessageId?: string; attachmentIds?: string[] }): Promise<{ runId: string; userMessage: StoredMessage }> {
    const { chats, keys, models, manager, db, attachments } = this.deps;
    const chat = await chats.require(user.id, chatId);
    const modelId = input.model ?? chat.model;
    if (!modelId) throw ApiError.badRequest('Choose a model first');
    const { provider, model: modelName } = parseModelId(modelId);

    const credentials = await keys.resolve(user.id, provider);
    const chatModel = await models.create({ provider, model: modelName, ...credentials });

    const runId = randomUUID();
    // Admission is decided in the database so the limits hold across every API instance.
    await failStaleForChat(db, chatId);
    if ((await countActiveForUser(db, user.id)) >= this.deps.maxConcurrentPerUser) throw new ApiError('Too many runs in progress. Wait for one to finish.', 429, 'too_many_runs');
    await insertRun(db, runId, chatId, user.id);
    let run: ActiveRun;
    try {
      run = manager.register(runId, chatId, user.id);
    } catch (error) {
      await finishRun(db, runId, 'failed', 'Could not start');
      throw error;
    }
    this.deps.persister.attach(run);
    try {
      // Everything that can fail on bad input comes first; the conversation is only changed by the final transactional insert.
      const files = await attachments.resolveForSend(user.id, input.attachmentIds ?? []);
      const { modelText, content } = buildUserContent(input.message, files);
      const userMessage = await chats.appendUserMessage(user.id, chatId, {
        editMessageId: input.editMessageId,
        message: {
          role: 'user', kind: 'text', content: input.message || '(attachments only)',
          ...(files.length ? { attachments: files.map(({ attachment }) => ({ id: attachment.id, name: attachment.name, mime: attachment.mime, kind: attachment.kind, size: attachment.size })), modelText } : {}),
        },
      });
      await attachments.link(user.id, files.map(({ attachment }) => attachment.id), userMessage.id);
      // The model's history is the conversation up to (not including) the message just added.
      const history = toModelHistory((await chats.messages(user.id, chatId)).filter((message) => message.id !== userMessage.id));
      const patch = chat.model !== modelId ? { model: modelId } : {};
      const isFirst = chat.title === DEFAULT_CHAT_TITLE && history.length === 0;
      if (isFirst || Object.keys(patch).length) await chats.update(user.id, chatId, { ...patch, ...(isFirst ? { title: titleFrom(input.message || files[0]?.attachment.name || 'Attachment') } : {}) });

      if (isFirst) run.emit('title', { title: titleFrom(input.message || files[0]?.attachment.name || 'Attachment') });
      this.execute(run, user, chat.workspaceId, modelId, chatModel, trimHistory([...history, new HumanMessage({ content })], this.deps.maxHistoryChars)).catch((error) => {
        // execute() reports its own failures; this only guards against a bug leaving the run (and process) in limbo.
        this.deps.logger.error({ err: error, runId: run.id }, 'run.crashed');
        run.emit('error', { message: 'The run failed unexpectedly' });
        manager.retire(run);
      });
      return { runId, userMessage: toWire(userMessage) as StoredMessage };
    } catch (error) {
      run.emit('error', { message: 'Could not start the run' });
      await finishRun(db, runId, 'failed', 'Could not start the run');
      manager.retire(run);
      throw error;
    }
  }

  /** The user's unfinished run for a chat, on this instance or any other. */
  async activeRunId(user: AuthUser, chatId: string): Promise<string | null> {
    return this.deps.manager.activeForChat(chatId, user.id)?.id ?? activeRunForChat(this.deps.db, user.id, chatId);
  }

  /** Cancels a run wherever it lives: directly when local, otherwise by flagging it for its owner to notice. */
  async cancel(user: AuthUser, runId: string): Promise<void> {
    const local = this.deps.manager.find(runId, user.id);
    if (local) { if (!local.finished) local.abort.abort(); return; }
    if (!(await requestCancel(this.deps.db, user.id, runId))) {
      if (!(await findRun(this.deps.db, user.id, runId))) throw ApiError.notFound('Run not found');
    }
  }

  /** Stored run state, for following a run that another instance owns. */
  findRun(user: AuthUser, runId: string): Promise<RunRow | null> { return findRun(this.deps.db, user.id, runId); }

  readStoredEvents(runId: string, afterSeq: number): Promise<RunEvent[]> { return readEvents(this.deps.db, runId, afterSeq); }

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
    // Order matters for followers on other instances: first make every event so far durable, then mark the run
    // finished, and only then announce it. A follower that sees a finished status can therefore read all events.
    await run.persisted?.();
    await finishRun(db, run.id, status, failure)
      .catch((error) => logger.error({ err: error, runId: run.id }, 'run.finalize_failed'));
    if (status === 'failed') run.emit('error', { message: failure });
    else run.emit('done', { status });
    manager.retire(run);
  }
}
