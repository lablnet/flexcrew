import type { ChatMessage, DisplayChatItem, ToolOutputItem } from '@flexcrew/client/types/chat.js';

export type { ToolOutputItem, DisplayChatItem } from '@flexcrew/client/types/chat.js';

export function isToolOutputItem(item: DisplayChatItem): item is ToolOutputItem {
  return 'type' in item && item.type === 'tool-output';
}

/** How far past an activity its result is looked for; a batch of parallel calls fits well inside. */
const RESULT_LOOKAHEAD = 16;

const isActivity = (message: ChatMessage): boolean => message.role === 'activity';
const isResult = (message: ChatMessage): boolean => message.role === 'tool' || message.kind === 'output' || message.kind === 'diff';

/** How far an unlabelled result may sit from its activity (a notice can come between them). */
const UNLABELLED_LOOKAHEAD = 3;

/**
 * The result that belongs to the activity at `index`, or -1.
 *
 * Tool calls of one model reply run at the same time, so the transcript can hold several
 * activities in a row followed by their results in any order. A result carrying a label (`meta`)
 * belongs to the activity with that label, wherever it is in the batch; a result without one
 * belongs to the nearest activity before it, so it is never taken across another activity.
 */
function findResult(messages: ChatMessage[], index: number, consumed: Set<number>): number {
  const label = messages[index].content;
  let passedAnotherActivity = false;
  for (let j = index + 1; j < Math.min(messages.length, index + 1 + RESULT_LOOKAHEAD); j++) {
    const candidate = messages[j];
    if (isActivity(candidate)) {
      passedAnotherActivity = true;
      continue;
    }
    if (!isResult(candidate) || consumed.has(j)) continue;
    if (candidate.meta ? candidate.meta === label : !passedAnotherActivity && j - index <= UNLABELLED_LOOKAHEAD) return j;
  }
  return -1;
}

/**
 * Whether an activity without a result is still running. It is while the turn works, nothing but
 * tool messages follow it, and no new activity started after a result: the model only asks for
 * more tools once every call of the previous batch has returned.
 */
function stillRunning(messages: ChatMessage[], index: number): boolean {
  let sawResult = false;
  for (let j = index + 1; j < messages.length; j++) {
    const later = messages[j];
    if (isActivity(later)) {
      if (sawResult) return false;
    } else if (isResult(later)) {
      sawResult = true;
    } else {
      return false;
    }
  }
  return true;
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

    if (isActivity(msg)) {
      const outputIdx = findResult(messages, i, consumed);
      if (outputIdx >= 0) {
        const outputMsg = messages[outputIdx];
        result.push({
          type: 'tool-output',
          id: outputMsg.id,
          activityId: msg.id,
          label: msg.content,
          content: outputMsg.content || '',
          timestamp: outputMsg.timestamp,
          attachments: outputMsg.attachments,
        });
        consumed.add(outputIdx);
        continue;
      }

      result.push({
        type: 'tool-output',
        id: msg.id,
        activityId: msg.id,
        label: msg.content,
        content: '',
        timestamp: msg.timestamp,
        pending: processing && stillRunning(messages, i),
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
