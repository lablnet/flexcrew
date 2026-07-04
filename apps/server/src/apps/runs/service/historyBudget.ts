import type { BaseMessage } from '@langchain/core/messages';
import { textOf } from './agentLoop.js';

/**
 * Keeps the most recent messages that fit a character budget (a cheap stand-in for tokens, ~4 chars each),
 * so long chats keep working instead of failing with a context-length error. The newest message is always
 * kept, and the kept window never starts with an assistant reply (providers reject that).
 */
export function trimHistory(history: readonly BaseMessage[], maxChars: number): BaseMessage[] {
  const kept: BaseMessage[] = [];
  let used = 0;
  for (let i = history.length - 1; i >= 0; i -= 1) {
    const message = history[i]!;
    const size = textOf(message.content).length;
    if (kept.length > 0 && used + size > maxChars) break;
    kept.unshift(message);
    used += size;
  }
  while (kept.length > 1 && kept[0]!.getType() !== 'human') kept.shift();
  return kept;
}
