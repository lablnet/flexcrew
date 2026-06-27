import { safeSkillHistoryMessage } from '../skills/SkillSafeMessages.js';
import {
  BaseMessage,
  HumanMessage,
  AIMessage,
  ToolMessage,
  SystemMessage,
} from '@langchain/core/messages';
import { SerializedMessage } from '../../types/session.js';

// Keep graph message identity in the existing metadata column for both storage formats.
const MESSAGE_ID = 'flexcrew_message_id';

/** The stable message id stored in a serialized message's metadata, if it has one. */
export function serializedMessageId(item: SerializedMessage): string | undefined {
  const id = item.additional_kwargs?.[MESSAGE_ID];
  return typeof id === 'string' && id ? id : undefined;
}

function sanitizePersistedToolContent(type: string, content: unknown): unknown {
  if (type !== 'tool' || !Array.isArray(content)) return content;
  return content.map((part) => {
    if (part && typeof part === 'object') {
      const obj = part as Record<string, unknown>;
      if (obj.type === 'image_url' || obj.type === 'image') {
        return { type: 'text', text: '[Screenshot omitted from persisted history]' };
      }
    }
    return part;
  });
}

/** Store message content and structured tool-call metadata without provider-specific re-parsing. */
export function serializeMessages(messages: BaseMessage[]): SerializedMessage[] {
  return messages.map(safeSkillHistoryMessage).map((m) => {
    const type = m.getType();
    return {
      type,
      content: sanitizePersistedToolContent(type, m.content),
      name: (m as any).name,
      tool_calls: (m as any).tool_calls,
      tool_call_id: (m as any).tool_call_id,
      additional_kwargs: m.id
        ? { ...m.additional_kwargs, [MESSAGE_ID]: m.id }
        : m.additional_kwargs,
    };
  });
}

/** Restore typed messages, passing structured calls at construction to preserve tool-result pairing. */
export function deserializeMessages(items: SerializedMessage[]): BaseMessage[] {
  return items.map((item) => {
    const { [MESSAGE_ID]: id, ...metadata } = item.additional_kwargs ?? {};
    const fields = {
      content: item.content as any,
      name: item.name,
      id: typeof id === 'string' ? id : undefined,
      additional_kwargs: metadata,
    };

    switch (item.type) {
      case 'human':
        return new HumanMessage(fields);
      case 'ai': {
        // Supply structured tool calls at construction; assigning them afterwards
        // makes LangChain misidentify modern saved messages as legacy provider output.
        return safeSkillHistoryMessage(new AIMessage({ ...fields, tool_calls: item.tool_calls as any }));
      }
      case 'tool':
        return safeSkillHistoryMessage(new ToolMessage({ ...fields, tool_call_id: item.tool_call_id || '' }));
      case 'system':
      default:
        return new SystemMessage(fields);
    }
  });
}
