import type { BaseLanguageModelInput } from '@langchain/core/language_models/base';
import { BaseChatModel, type BaseChatModelCallOptions } from '@langchain/core/language_models/chat_models';
import { SystemMessage, coerceMessageLikeToMessage, type AIMessageChunk } from '@langchain/core/messages';
import { RunnableBinding, type Runnable } from '@langchain/core/runnables';
import { IterableReadableStream } from '@langchain/core/utils/stream';
import { prepareModelHistory } from './modelHistory.js';
import { currentAgentScope, type AgentScope } from '../agent/scope.js';
import { estimateCostUsd } from '../services/agent/budget.js';
import { estimateTokens } from '../utils/tokens.js';
import { isRateLimitError } from '../services/llm/providerLimiter.js';
import { assertPrivateModel } from '../services/privacy/runtime.js';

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

function textOf(content: unknown): string {
  if (typeof content === 'string') return content;
  return Array.isArray(content) ? content.map(part => (typeof part?.text === 'string' ? part.text : '')).join('') : '';
}

/**
 * Tell the chat's scope what a model call used: the provider's own counts when it reports them,
 * otherwise a local estimate (so limits still act with providers that report nothing).
 */
function reportUsage(
  scope: AgentScope | undefined,
  modelId: string,
  input: BaseLanguageModelInput,
  reported: AIMessageChunk['usage_metadata'],
  outputText: () => string
): void {
  if (!scope?.onModelUsage) return;
  const inputTokens = reported?.input_tokens ?? estimateTokens(typeof input === 'string' ? input : JSON.stringify(input), modelId);
  const outputTokens = reported?.output_tokens ?? estimateTokens(outputText(), modelId);
  try {
    scope.onModelUsage({ model: modelId, inputTokens, outputTokens, usd: estimateCostUsd(inputTokens, outputTokens, modelId) });
  } catch {
    // Usage accounting must never fail a model call.
  }
}

/**
 * Keep request preparation and reply attribution at the adapter boundary, including tool-bound
 * clones. With a `limitKey`, calls made inside an `AgentScope` that has a provider limiter go
 * through it; without a scope or limiter (the CLI) nothing changes.
 */
export function wrapModelRequests(model: ChatRunnable, modelId: string, limitKey?: string, endpoint?: string): void {
  if (wrapped.has(model)) return;
  wrapped.add(model);
  if (model instanceof BaseChatModel && model.bindTools) {
    const bindTools = model.bindTools.bind(model);
    model.bindTools = (...args) => {
      const bound = bindTools(...args);
      const inner: unknown = RunnableBinding.isRunnableBinding(bound) ? bound.bound : undefined;
      wrapModelRequests(inner instanceof BaseChatModel ? inner : bound, modelId, limitKey, endpoint);
      return bound;
    };
  }

  const invoke = model.invoke.bind(model);
  model.invoke = async (input, options) => {
    assertPrivateModel(modelId, endpoint);
    const prepared = prepareInput(input, modelId);
    const scope = currentAgentScope();
    await scope?.beforeModelCall?.(options?.signal);
    const limiter = limitKey ? scope?.providerLimiter : undefined;
    const message = limiter
      ? await limiter.run(limitKey!, () => invoke(prepared, options), { signal: options?.signal, onWait: scope?.onProviderWait })
      : await invoke(prepared, options);
    reportUsage(scope, modelId, prepared, message.usage_metadata, () => textOf(message.content));
    message.additional_kwargs = { ...message.additional_kwargs, flexcrew_model: modelId };
    return message;
  };

  const stream = model.stream.bind(model);
  model.stream = async (input, options) => {
    assertPrivateModel(modelId, endpoint);
    const scope = currentAgentScope();
    await scope?.beforeModelCall?.(options?.signal);
    const prepared = prepareInput(input, modelId);
    const limiter = limitKey ? scope?.providerLimiter : undefined;
    // A stream holds its slot until the last chunk; a rate-limit answer pauses the key for everyone.
    const release = limiter ? await limiter.acquire(limitKey!, { signal: options?.signal, onWait: scope?.onProviderWait }) : undefined;
    const noteFailure = (error: unknown) => {
      if (limiter && isRateLimitError(error)) limiter.noteRateLimit(limitKey!, error);
    };
    let chunks: Awaited<ReturnType<typeof stream>>;
    try {
      chunks = await stream(prepared, options);
    } catch (error) {
      noteFailure(error);
      release?.();
      throw error;
    }
    async function* attributedChunks() {
      let first = true;
      let reported: AIMessageChunk['usage_metadata'];
      let text = '';
      try {
        for await (const chunk of chunks) {
          // LangChain joins string metadata across chunks; the identity must appear only once.
          if (first) chunk.additional_kwargs = { ...chunk.additional_kwargs, flexcrew_model: modelId };
          first = false;
          if (scope?.onModelUsage) {
            if (chunk.usage_metadata) reported = chunk.usage_metadata;
            text += textOf(chunk.content);
          }
          yield chunk;
        }
        reportUsage(scope, modelId, prepared, reported, () => text);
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
