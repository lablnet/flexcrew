import type { ChatMessage, Interaction, RunEvent } from './types.js';

export interface ChatState {
  messages: ChatMessage[];
  /** Text streamed since the last completed message. */
  streamText: string;
  processing: boolean;
  error: string | null;
  /** Highest event id applied; reconnects ask the server only for what comes after it. */
  lastEventId: number;
  /** Approvals and questions the run is waiting on. */
  interactions: Interaction[];
}

export const initialChatState: ChatState = { messages: [], streamText: '', processing: false, error: null, lastEventId: 0, interactions: [] };

/** Adds a message unless one with the same id exists (replayed events must not duplicate history). */
function withMessage(messages: ChatMessage[], message: ChatMessage): ChatMessage[] {
  return messages.some((existing) => existing.id === message.id) ? messages : [...messages, message];
}

/** Pure reducer: applies one streamed run event to the chat view state. */
export function applyRunEvent(state: ChatState, event: RunEvent): ChatState {
  const base = { ...state, lastEventId: Math.max(state.lastEventId, event.id) };
  switch (event.type) {
    case 'delta': return { ...base, streamText: state.streamText + event.data.text, processing: true };
    // A persisted assistant message replaces the text that was being streamed for it.
    case 'message': return { ...base, messages: withMessage(state.messages, event.data), streamText: event.data.role === 'assistant' ? '' : state.streamText };
    case 'title': return base;
    case 'done': return { ...base, processing: false, streamText: '', interactions: [] };
    case 'error': return { ...base, processing: false, streamText: '', error: event.data.message, interactions: [] };
    case 'interaction': {
      const { resolved, ...interaction } = event.data;
      const others = state.interactions.filter((entry) => entry.id !== interaction.id);
      return { ...base, interactions: resolved ? others : [...others, interaction] };
    }
  }
}

/** Status line under the transcript while the agent works, based on the latest message. */
export function statusLine(messages: readonly ChatMessage[], processing: boolean): string {
  if (!processing) return '';
  const last = messages.at(-1);
  return last?.role === 'activity' ? last.content : 'Thinking…';
}
