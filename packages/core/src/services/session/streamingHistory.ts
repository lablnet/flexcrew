import type { LLMResult } from '@langchain/core/outputs';
import { AIMessage, type BaseMessage } from '@langchain/core/messages';
import { sanitizeMessageHistory } from './sanitizeMessageHistory.js';

/** Persist visible assistant text independently of graph completion. */
export class StreamingHistory {
  private entries = new Map<string, AIMessage>();
  private texts = new Map<string, string>();
  private timer?: ReturnType<typeof setTimeout>;
  private closed = false;

  /** Inject snapshot I/O and the pre-turn history boundary for deterministic draft merging. */
  constructor(
    private readonly read: () => BaseMessage[],
    private readonly write: (messages: BaseMessage[]) => void,
    private readonly historyLength: number,
    private readonly model?: string,
  ) {}

  readonly callbacks = {
    /** Accumulate this model run's visible text and schedule a bounded-frequency snapshot write. */
    handleLLMNewToken: (token: string, _indices: unknown, runId: string) => {
      if (this.closed || !token) return;
      const text = (this.texts.get(runId) ?? '') + token;
      this.texts.set(runId, text);
      this.entries.set(
        runId,
        new AIMessage({
          content: text,
          additional_kwargs: { stream_id: runId, stream_partial: true, ...(this.model ? { flexcrew_model: this.model } : {}) },
        })
      );
      if (!this.timer)
        this.timer = setTimeout(() => {
          this.timer = undefined;
          this.flush();
        }, 200);
    },
    /** Replace a partial draft with the complete structured message, including tool calls. */
    handleLLMEnd: (output: LLMResult, runId: string) => {
      if (this.closed) return;
      const generation = output.generations?.[0]?.[0];
      const message =
        generation && 'message' in generation ? (generation.message as AIMessage) : undefined;
      if (message)
        this.entries.set(
          runId,
          new AIMessage({
            content: message.content,
            tool_calls: message.tool_calls ?? [],
            additional_kwargs: { ...(this.model ? { flexcrew_model: this.model } : {}), ...message.additional_kwargs, stream_id: runId },
          })
        );
      this.flush();
    },
    /** Retain the last visible tokens even when the model never emits its completion callback. */
    handleLLMError: () => this.flush(),
  };

  /** Merge streamed messages into the current checkpoint without duplicating complete responses. */
  merge(messages: BaseMessage[]): BaseMessage[] {
    const merged = [...messages];
    let cursor = this.historyLength;
    for (const entry of this.entries.values()) {
      if (!entry.content && !entry.tool_calls?.length) continue;
      const match = merged.findIndex((candidate, index) => {
        if (index < cursor || candidate.getType() !== 'ai') return false;
        const ai = candidate as AIMessage;
        if (ai.additional_kwargs?.stream_id === entry.additional_kwargs.stream_id) return true;
        const ids = entry.tool_calls?.map((call) => call.id).filter(Boolean) ?? [];
        if (ids.length) return ids.every((id) => ai.tool_calls?.some((call) => call.id === id));
        return JSON.stringify(ai.content) === JSON.stringify(entry.content);
      });
      if (match >= 0) {
        // Replace our partial draft; keep a graph-provided full message intact.
        if (merged[match].additional_kwargs?.stream_id === entry.additional_kwargs.stream_id)
          merged[match] = entry;
        cursor = match + 1;
      } else {
        merged.push(entry);
        cursor = merged.length;
      }
    }
    return sanitizeMessageHistory(merged);
  }

  /** Persist accumulated visible text without waiting for graph/model completion. */
  flush(): void {
    if (this.closed || !this.entries.size) return;
    this.write(this.merge(this.read()));
  }

  /** Cancel pending writes after the turn is finalized and ignore late streaming callbacks. */
  close(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.closed = true;
  }
}
