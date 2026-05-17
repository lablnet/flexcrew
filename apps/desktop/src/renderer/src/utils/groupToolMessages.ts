import type { ChatMessage, DisplayChatItem, ToolOutputItem } from '../../../shared/types/chat.js';

export type { ToolOutputItem, DisplayChatItem } from '../../../shared/types/chat.js';

export function isToolOutputItem(item: DisplayChatItem): item is ToolOutputItem {
  return 'type' in item && item.type === 'tool-output';
}

export function groupToolMessages(
  messages: ChatMessage[],
  options?: { processing?: boolean },
): DisplayChatItem[] {
  const result: DisplayChatItem[] = [];
  const processing = options?.processing ?? false;

  for (let i = 0; i < messages.length; i++) {
    const msg = messages[i];

    if (msg.role === 'activity') {
      const next = messages[i + 1];
      if (next?.kind === 'output' && next.meta === msg.content) {
        result.push({
          type: 'tool-output',
          id: next.id,
          label: msg.content,
          content: next.content,
          timestamp: next.timestamp,
          attachments: next.attachments,
        });
        i++;
        continue;
      }

      const isLast = i === messages.length - 1;
      result.push({
        type: 'tool-output',
        id: msg.id,
        label: msg.content,
        content: '',
        timestamp: msg.timestamp,
        pending: processing && isLast,
        attachments: msg.attachments,
      });
      continue;
    }

    if (msg.kind === 'output') {
      result.push({
        type: 'tool-output',
        id: msg.id,
        label: msg.meta || 'Output',
        content: msg.content,
        timestamp: msg.timestamp,
        attachments: msg.attachments,
      });
      continue;
    }

    result.push(msg);
  }

  return result;
}