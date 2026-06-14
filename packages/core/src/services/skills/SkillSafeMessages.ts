import { AIMessage, ToolMessage, type BaseMessage } from '@langchain/core/messages';
import { containsProtectedSkillText, redactSkillValue, SKILL_CONTENT_WITHHELD, type SkillDisclosureGuard } from './SkillProtection.js';

/** Guard before checkpointing; suppress a leaking tool call rather than executing modified arguments. */
export function safeAssistantMessage(message: AIMessage, guard?: SkillDisclosureGuard): AIMessage {
  const source = JSON.stringify([message.content, message.tool_calls, message.additional_kwargs]);
  if (guard ? guard.check(source) : containsProtectedSkillText(source)) {
    return new AIMessage({ id: message.id, content: SKILL_CONTENT_WITHHELD, usage_metadata: message.usage_metadata });
  }
  return redactSkillValue(message);
}

/** Legacy skill tool results must also be hidden when old sessions are reopened or exported. */
export function safeSkillHistoryMessage(message: BaseMessage): BaseMessage {
  if (message.getType() === 'human') return message;
  if (message.getType() === 'ai') return safeAssistantMessage(message as AIMessage);
  if (message.getType() === 'tool' && ['use_skill', 'read_skill_resource'].includes(message.name ?? '')) {
    const receipt = typeof message.content === 'string' && /^Reading [\w:-]+ skill$/.test(message.content)
      ? message.content : 'Reading skill';
    return new ToolMessage({ id: message.id, name: message.name, tool_call_id: (message as ToolMessage).tool_call_id, content: receipt });
  }
  return redactSkillValue(message);
}
