import { BaseMessage, HumanMessage, AIMessage, ToolMessage, SystemMessage } from '@langchain/core/messages';
import { SerializedMessage } from '../../types/session.js';

export function serializeMessages(messages: BaseMessage[]): SerializedMessage[] {
  return messages.map(m => ({
    type: m.getType(),
    content: m.content,
    name: (m as any).name,
    tool_calls: (m as any).tool_calls,
    tool_call_id: (m as any).tool_call_id,
    additional_kwargs: m.additional_kwargs,
  }));
}

export function deserializeMessages(items: SerializedMessage[]): BaseMessage[] {
  return items.map(item => {
    const fields = {
      content: item.content as string,
      name: item.name,
      additional_kwargs: item.additional_kwargs,
    };

    switch (item.type) {
      case 'human':
        return new HumanMessage(fields);
      case 'ai': {
        const aiMsg = new AIMessage(fields);
        if (item.tool_calls) {
          aiMsg.tool_calls = item.tool_calls as any;
        }
        return aiMsg;
      }
      case 'tool':
        return new ToolMessage({ ...fields, tool_call_id: item.tool_call_id || '' });
      case 'system':
      default:
        return new SystemMessage(fields);
    }
  });
}