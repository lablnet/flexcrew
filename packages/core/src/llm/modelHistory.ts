import { AIMessage, type BaseMessage } from '@langchain/core/messages';

const privateFields = new Set([
  'reasoning', 'reasoning_content', 'reasoning_details', 'thinking', 'signature',
  'thoughtSignature', 'thought_signature', '__gemini_function_call_thought_signatures__',
]);

/** Prepare an outgoing copy: reasoning signatures belong to their originating model, not portable chat history. */
export function prepareModelHistory(messages: BaseMessage[], targetModel: string): BaseMessage[] {
  return messages.flatMap(message => {
    if (message.getType() !== 'ai') return [message];
    const ai = message as AIMessage;
    const sameModel = ai.additional_kwargs.flexcrew_model === targetModel;
    const anthropic = targetModel.startsWith('anthropic:');
    const content = typeof ai.content === 'string' ? ai.content : ai.content.filter(block => {
      if (typeof block === 'string') return true;
      const reasoning = ['thinking', 'redacted_thinking', 'reasoning', 'reasoning_content'].includes(block.type) || block.thought === true;
      if (!reasoning) return true;
      if (!sameModel) return false;
      // An interrupted Claude stream may have visible thinking but no completed signature.
      if (anthropic && block.type === 'thinking') return typeof block.signature === 'string' && block.signature.length > 0;
      return true;
    });
    if (!content.length && !ai.tool_calls?.length) return [];
    if (sameModel && (typeof content === 'string' || content.length === ai.content.length)) return [message];
    const additional_kwargs = { ...ai.additional_kwargs };
    if (!sameModel) for (const field of privateFields) delete additional_kwargs[field];
    return [new AIMessage({
      ...ai, content, additional_kwargs,
      response_metadata: sameModel ? ai.response_metadata : {},
    })];
  });
}
