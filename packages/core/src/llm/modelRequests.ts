import type { BaseLanguageModelInput } from '@langchain/core/language_models/base';
import { BaseChatModel, type BaseChatModelCallOptions } from '@langchain/core/language_models/chat_models';
import { SystemMessage, coerceMessageLikeToMessage, type AIMessageChunk } from '@langchain/core/messages';
import { RunnableBinding, type Runnable } from '@langchain/core/runnables';
import { IterableReadableStream } from '@langchain/core/utils/stream';
import { prepareModelHistory } from './modelHistory.js';
import { currentAgentScope } from '../agent/scope.js';
import { isRateLimitError } from '../services/llm/providerLimiter.js';

type ChatRunnable = Runnable<BaseLanguageModelInput, AIMessageChunk, BaseChatModelCallOptions>;
const wrapped = new WeakSet<ChatRunnable>();

function prepareInput(input: BaseLanguageModelInput, modelId: string): BaseLanguageModelInput {
  if (typeof input === 'string') return input;
  const messages = Array.isArray(input) ? input.map(coerceMessageLikeToMessage) : input.toChatMessages();
  const history = prepareModelHistory(messages, modelId);
  const system = history.filter(message => message.getType() === 'system')
    .map(message => typeof message.content === 'string' ? message.content : JSON.stringify(message.content))
    .filter(Boolean);
  const conversation = history.filter(message => message.getType() !== 'system');
  return system.length ? [new SystemMessage(system.join('\n\n')), ...conversation] : conversation;
}

/**
 * Keep request preparation and reply attribution at the adapter boundary, including tool-bound
 * clones. With a `limitKey`, calls made inside an `AgentScope` that has a provider limiter go
 * through it; without a scope or limiter (the CLI) nothing changes.
 */
export function wrapModelRequests(model: ChatRunnable, modelId: string, limitKey?: string): void {
  if (wrapped.has(model)) return;
  wrapped.add(model);
  if (model instanceof BaseChatModel && model.bindTools) {
    const bindTools = model.bindTools.bind(model);
    model.bindTools = (...args) => {
      const bound = bindTools(...args);
      const inner: unknown = RunnableBinding.isRunnableBinding(bound) ? bound.bound : undefined;
      wrapModelRequests(inner instanceof BaseChatModel ? inner : bound, modelId, limitKey);
      return bound;
    };
  }

  const invoke = model.invoke.bind(model);
  model.invoke = async (input, options) => {
    const prepared = prepareInput(input, modelId);
    const scope = currentAgentScope();
    const limiter = limitKey ? scope?.providerLimiter : undefined;
    const message = limiter
      ? await limiter.run(limitKey!, () => invoke(prepared, options), { signal: options?.signal, onWait: scope?.onProviderWait })
      : await invoke(prepared, options);
    message.additional_kwargs = { ...message.additional_kwargs, flexcrew_model: modelId };
    return message;
  };

  const stream = model.stream.bind(model);
  model.stream = async (input, options) => {
    const scope = currentAgentScope();
    const limiter = limitKey ? scope?.providerLimiter : undefined;
    // A stream holds its slot until the last chunk; a rate-limit answer pauses the key for everyone.
    const release = limiter ? await limiter.acquire(limitKey!, { signal: options?.signal, onWait: scope?.onProviderWait }) : undefined;
    const noteFailure = (error: unknown) => {
      if (limiter && isRateLimitError(error)) limiter.noteRateLimit(limitKey!, error);
    };
    let chunks: Awaited<ReturnType<typeof stream>>;
    try {
      chunks = await stream(prepareInput(input, modelId), options);
    } catch (error) {
      noteFailure(error);
      release?.();
      throw error;
    }
    async function* attributedChunks() {
      let first = true;
      try {
        for await (const chunk of chunks) {
          // LangChain joins string metadata across chunks; the identity must appear only once.
          if (first) chunk.additional_kwargs = { ...chunk.additional_kwargs, flexcrew_model: modelId };
          first = false;
          yield chunk;
        }
      } catch (error) {
        noteFailure(error);
        throw error;
      } finally {
        // Also runs when the consumer stops reading early (Stop).
        release?.();
      }
    }
    return IterableReadableStream.fromAsyncGenerator(attributedChunks());
  };
}
