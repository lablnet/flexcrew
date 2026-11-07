import type { ChatMessage } from './types.js';

export interface TimelineTurn { id: string; position: number; preview: string; time: string }

/** One entry per user message, newest last, with a short preview. Forking from a turn keeps everything up to its reply. */
export function timelineTurns(messages: readonly ChatMessage[]): TimelineTurn[] {
  let position = 0;
  return messages.filter((m) => m.role === 'user').map((m) => {
    position += 1;
    const line = m.content.replace(/\s+/g, ' ').trim();
    return { id: m.id, position, preview: line.length > 70 ? `${line.slice(0, 67)}…` : line || '(attachment)', time: m.timestamp };
  });
}

/** The id of the last message of a turn: the reply that follows the user message, else the user message itself. */
export function turnEndId(messages: readonly ChatMessage[], userMessageId: string): string {
  const start = messages.findIndex((m) => m.id === userMessageId);
  if (start < 0) return userMessageId;
  let end = start;
  for (let i = start + 1; i < messages.length && messages[i]!.role !== 'user'; i += 1) if (messages[i]!.role === 'assistant') end = i;
  return messages[end]!.id;
}
