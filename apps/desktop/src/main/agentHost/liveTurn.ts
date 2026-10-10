/**
 * What a running turn has shown so far. A turn tells its window what it does through events (a
 * tool starts, a result arrives, text streams in). A window that was showing another chat at the
 * time never got them, and the conversation itself is only updated when the turn ends, so opening
 * a chat that is working in the background would show nothing of its current turn. This keeps the
 * turn's items so a window that starts showing the chat can be given them with the chat's state.
 */
import type { ChatMessage } from '../../shared/types.js';

/** Items kept per turn; a very long turn keeps its most recent ones. */
export const LIVE_TURN_LIMIT = 300;

export function createLiveTurn(limit: number = LIVE_TURN_LIMIT) {
  let items: ChatMessage[] = [];
  let streaming = '';

  return {
    /** A new turn starts, or the turn is over: nothing of it is live any more. */
    reset(): void {
      items = [];
      streaming = '';
    },
    append(message: ChatMessage): void {
      items.push(message);
      if (items.length > limit) items = items.slice(-limit);
    },
    /** Follow the text the model is writing: the latest full text while it streams, nothing between replies. */
    stream(channel: string, payload: unknown): void {
      if (channel === 'agent:stream-token') streaming = String((payload as { full?: unknown } | null)?.full ?? '');
      else if (channel === 'agent:stream-start' || channel === 'agent:stream-end') streaming = '';
    },
    /** Everything shown so far, in order, and the text being written right now. */
    snapshot(): { items: ChatMessage[]; streaming: string } {
      return { items: [...items], streaming };
    },
    get size(): number {
      return items.length;
    },
  };
}
