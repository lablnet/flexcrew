import type { ChatMessage, DisplayChatItem, ToolOutputItem } from '@flexcrew/client/types/chat.js';

export type { ToolOutputItem, DisplayChatItem } from '@flexcrew/client/types/chat.js';

export function isToolOutputItem(item: DisplayChatItem): item is ToolOutputItem {
  return 'type' in item && item.type === 'tool-output';
}

export function groupToolMessages(
  messages: ChatMessage[],
  options?: { processing?: boolean },
): DisplayChatItem[] {
  const result: DisplayChatItem[] = [];
  const consumed = new Set<number>();
  const processing = options?.processing ?? false;

  for (let i = 0; i < messages.length; i++) {
    if (consumed.has(i)) continue;
    const msg = messages[i];

    if (msg.role === 'activity') {
      // Find the corresponding tool output (immediate next or within following 3 messages)
      let outputMsg: ChatMessage | undefined;
      let outputIdx = -1;

      for (let j = i + 1; j < Math.min(messages.length, i + 4); j++) {
        if (consumed.has(j)) continue;
        const candidate = messages[j];
        if (candidate.role === 'tool' || candidate.kind === 'output' || candidate.kind === 'diff') {
          if (!candidate.meta || candidate.meta === msg.content) {
            outputMsg = candidate;
            outputIdx = j;
            break;
          }
        }
        if (candidate.role === 'activity') break;
      }

      if (outputMsg) {
        result.push({
          type: 'tool-output',
          id: outputMsg.id,
          label: msg.content,
          content: outputMsg.content || '',
          timestamp: outputMsg.timestamp,
          attachments: outputMsg.attachments,
        });
        consumed.add(outputIdx);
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