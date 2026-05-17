import type { BaseLanguageModelInput } from '@langchain/core/language_models/base';
import { BaseChatModel, type BaseChatModelCallOptions } from '@langchain/core/language_models/chat_models';
import { SystemMessage, coerceMessageLikeToMessage, type AIMessageChunk } from '@langchain/core/messages';
import { RunnableBinding, type Runnable } from '@langchain/core/runnables';
import { IterableReadableStream } from '@langchain/core/utils/stream';
import { prepareModelHistory } from './modelHistory.js';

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

/** Keep request preparation and reply attribution at the adapter boundary, including tool-bound clones. */
export function wrapModelRequests(model: ChatRunnable, modelId: string): void {
  if (wrapped.has(model)) return;
  wrapped.add(model);
  if (model instanceof BaseChatModel && model.bindTools) {
    const bindTools = model.bindTools.bind(model);
    model.bindTools = (...args) => {
      const bound = bindTools(...args);
      const inner: unknown = RunnableBinding.isRunnableBinding(bound) ? bound.bound : undefined;
      wrapModelRequests(inner instanceof BaseChatModel ? inner : bound, modelId);
      return bound;
    };
  }

  const invoke = model.invoke.bind(model);
  model.invoke = async (input, options) => {
    const message = await invoke(prepareInput(input, modelId), options);
    message.additional_kwargs = { ...message.additional_kwargs, flexcrew_model: modelId };
    return message;
  };

  const stream = model.stream.bind(model);
  model.stream = async (input, options) => {
    const chunks = await stream(prepareInput(input, modelId), options);
    async function* attributedChunks() {
      let first = true;
      for await (const chunk of chunks) {
        // LangChain joins string metadata across chunks; the identity must appear only once.
        if (first) chunk.additional_kwargs = { ...chunk.additional_kwargs, flexcrew_model: modelId };
        first = false;
        yield chunk;
      }
    }
    return IterableReadableStream.fromAsyncGenerator(attributedChunks());
  };
}
