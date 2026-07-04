import { randomUUID } from 'node:crypto';
import { AIMessage, HumanMessage, type BaseMessage } from '@langchain/core/messages';

/**
 * Appending conversation turns that were produced outside an agent run — e.g. finalized captions
 * from a native realtime voice call (OpenAI Realtime, Gemini Live) — to the agent's history.
 *
 * Rules:
 * - While a turn is running the agent replaces `context.state.messages` when it finishes, so writes
 *   made meanwhile would be lost. They are queued and flushed (in order) once the turn completes.
 * - An entry is never placed between an assistant tool call and its tool results; it goes before
 *   the unanswered tool call instead.
 * - Every message gets a stable id (needed for message versions) and its text is capped.
 * - Queued entries remember their session and are dropped if the conversation changed meanwhile,
 *   so a caption can never land in a different chat.
 */

/** Minimal agent surface this service writes to (satisfied by `AgentInstance`). */
export interface ExternalTurnTarget {
  readonly sessionName: string;
  readonly context: { state: { messages: BaseMessage[] } };
  saveHistory(): void;
}

export interface ExternalTurn {
  role: 'user' | 'assistant';
  text: string;
  /** Short tag stored as `additional_kwargs.via` (e.g. `'voice'`). */
  source: string;
  /** Extra string metadata stored on the message (e.g. `{ voiceModel }`). */
  metadata?: Record<string, string | undefined>;
}

export type ExternalTurnResult =
  | { status: 'appended' | 'queued'; id: string }
  | { status: 'rejected'; reason: 'empty' | 'queue-full' };

export interface ExternalTurnWriterOptions {
  /** Longest stored text; longer captions are truncated. Default 8000. */
  maxChars?: number;
  /** Most entries waiting for a running turn. Default 200. */
  maxQueued?: number;
  /** Called after messages were written and persisted (e.g. to publish them to the UI). */
  onWritten?: (target: ExternalTurnTarget, messages: readonly BaseMessage[]) => void;
  now?: () => Date;
  createId?: () => string;
}

const MAX_METADATA_VALUE_CHARS = 120;
const METADATA_KEY = /^[A-Za-z][A-Za-z0-9_]{0,31}$/;
const RESERVED_KEYS = new Set(['timestamp', 'via', 'attachments', 'tool_calls']);

/** Tool call ids requested by an assistant message (LangChain `tool_calls`). */
function requestedToolCallIds(message: BaseMessage): string[] {
  if (message.getType() !== 'ai') return [];
  const calls = (message as AIMessage).tool_calls ?? [];
  return calls.map((call) => call.id).filter((id): id is string => typeof id === 'string' && id.length > 0);
}

/**
 * Index where an external message can be inserted without splitting a tool call from its results:
 * the end of the list, or just before the latest assistant message whose tool calls are not all answered.
 */
export function findExternalInsertIndex(messages: readonly BaseMessage[]): number {
  const answered = new Set<string>();
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i]!;
    if (message.getType() === 'tool') {
      const id = (message as unknown as { tool_call_id?: unknown }).tool_call_id;
      if (typeof id === 'string') answered.add(id);
      continue;
    }
    const requested = requestedToolCallIds(message);
    if (requested.length > 0 && requested.some((id) => !answered.has(id))) return i;
    // Any other message ends the trailing tool exchange; everything before it is complete.
    if (requested.length === 0) return messages.length;
    // A fully answered tool call: keep scanning in case an earlier one is still open.
  }
  return messages.length;
}

/**
 * Serializes external writes with agent turns. Use one writer per agent host and run every turn
 * through `track` so writes during the turn are deferred.
 */
export class ExternalTurnWriter {
  private activeTurns = 0;
  private readonly queue: Array<{ target: ExternalTurnTarget; sessionName: string; message: BaseMessage }> = [];
  private readonly maxChars: number;
  private readonly maxQueued: number;
  private readonly now: () => Date;
  private readonly createId: () => string;

  constructor(private readonly options: ExternalTurnWriterOptions = {}) {
    this.maxChars = options.maxChars ?? 8000;
    this.maxQueued = options.maxQueued ?? 200;
    this.now = options.now ?? (() => new Date());
    this.createId = options.createId ?? randomUUID;
  }

  /** Whether an agent turn is currently running (writes are being queued). */
  get busy(): boolean {
    return this.activeTurns > 0;
  }

  /** Number of entries waiting for the running turn to finish. */
  get pending(): number {
    return this.queue.length;
  }

  /**
   * Run an agent turn; external writes made meanwhile are queued and flushed when the last running
   * turn settles (successfully or not).
   */
  async track<T>(work: () => Promise<T>): Promise<T> {
    this.activeTurns += 1;
    try {
      return await work();
    } finally {
      this.activeTurns -= 1;
      if (this.activeTurns === 0) this.flush();
    }
  }

  /** Append (or queue, while a turn runs) one external turn for `target`. */
  append(target: ExternalTurnTarget, turn: ExternalTurn): ExternalTurnResult {
    const message = this.buildMessage(turn);
    if (!message) return { status: 'rejected', reason: 'empty' };
    const id = message.id!;
    if (this.busy) {
      if (this.queue.length >= this.maxQueued) return { status: 'rejected', reason: 'queue-full' };
      this.queue.push({ target, sessionName: target.sessionName, message });
      return { status: 'queued', id };
    }
    this.write(target, [message]);
    return { status: 'appended', id };
  }

  /** Write queued entries for their (unchanged) sessions; entries for a switched chat are dropped. */
  private flush(): void {
    if (this.queue.length === 0) return;
    const entries = this.queue.splice(0);
    const byTarget = new Map<ExternalTurnTarget, BaseMessage[]>();
    for (const entry of entries) {
      if (entry.target.sessionName !== entry.sessionName) continue;
      const list = byTarget.get(entry.target) ?? [];
      list.push(entry.message);
      byTarget.set(entry.target, list);
    }
    for (const [target, messages] of byTarget) this.write(target, messages);
  }

  private write(target: ExternalTurnTarget, messages: BaseMessage[]): void {
    const history = target.context.state.messages;
    history.splice(findExternalInsertIndex(history), 0, ...messages);
    target.saveHistory();
    this.options.onWritten?.(target, messages);
  }

  private buildMessage(turn: ExternalTurn): BaseMessage | null {
    const text = typeof turn.text === 'string' ? turn.text.trim() : '';
    if (!text) return null;
    const content = text.length > this.maxChars ? `${text.slice(0, this.maxChars)}…` : text;
    const kwargs: Record<string, unknown> = {
      timestamp: this.now().toISOString(),
      via: String(turn.source).slice(0, 32),
    };
    for (const [key, value] of Object.entries(turn.metadata ?? {})) {
      if (typeof value !== 'string' || !METADATA_KEY.test(key) || RESERVED_KEYS.has(key)) continue;
      kwargs[key] = value.slice(0, MAX_METADATA_VALUE_CHARS);
    }
    const fields = { content, id: this.createId(), additional_kwargs: kwargs };
    return turn.role === 'user' ? new HumanMessage(fields) : new AIMessage(fields);
  }
}
