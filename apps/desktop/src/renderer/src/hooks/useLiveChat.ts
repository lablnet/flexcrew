import { useCallback, useEffect, useReducer, useState } from 'react';
import type { DesktopAgentState } from '../../../shared/types/index.js';
import type { PendingApproval } from '../../../shared/types/approval.js';
import { BESIDE_IDLE, besideMessages, enqueueBeside, isBesideCommand, nextBesideMessage, reduceBeside, type BesideChatState } from '../lib/besideChat.js';
import { ipcErrorMessage } from '../lib/ipcError.js';

/**
 * How one chat is reached from a view that shows it (the pane beside the open chat, or a window of
 * its own). Both go through the host with the chat fixed, so a view can only ever act on its chat.
 */
export interface LiveChatApi {
  open(): Promise<DesktopAgentState | null>;
  /** The view stops showing the chat (the host releases it, or keeps a working one going). */
  close(): void;
  send(text: string): Promise<{ started: boolean; state: DesktopAgentState | null }>;
  interrupt(): void;
  approve(id: string, choice: 'once' | 'always' | 'deny'): void;
  onEvent(cb: (event: { channel: string; payload: unknown }) => void): () => void;
}

type Action = { type: 'event'; channel: string; payload: unknown } | { type: 'reset' } | { type: 'error'; message: string } | { type: 'sending' } | { type: 'answered' };

function reducer(current: BesideChatState, action: Action): BesideChatState {
  if (action.type === 'reset') return BESIDE_IDLE;
  if (action.type === 'error') return { ...current, error: action.message, processing: false };
  if (action.type === 'answered') return { ...current, approval: null };
  if (action.type === 'sending') return { ...current, error: null, processing: true };
  return reduceBeside(current, action.channel, action.payload);
}

/**
 * A chat shown with its own composer: its state and live turn, sending, stopping and answering an
 * approval. `api` is null while no chat is shown; it must be stable for as long as the same chat is
 * shown (the effect restarts when it changes).
 */
export function useLiveChat(api: LiveChatApi | null) {
  const [chat, dispatch] = useReducer(reducer, BESIDE_IDLE);
  const [opening, setOpening] = useState(false);
  const [text, setText] = useState('');
  // Messages written while the chat works; they go out one at a time, only to this chat, and wait after Stop or an error.
  const [queue, setQueue] = useState<string[]>([]);
  const [held, setHeld] = useState(false);

  useEffect(() => {
    dispatch({ type: 'reset' });
    // What was waiting belongs to the chat that was shown; it is never sent to another.
    setQueue([]);
    setHeld(false);
    if (!api) return;
    let cancelled = false;
    const unsubscribe = api.onEvent(event => dispatch({ type: 'event', channel: event.channel, payload: event.payload }));
    setOpening(true);
    api.open().then(
      state => { if (!cancelled && state) dispatch({ type: 'event', channel: 'agent:state', payload: state }); },
      error => { if (!cancelled) dispatch({ type: 'error', message: ipcErrorMessage(error, 'That chat could not be opened here.') }); },
    ).finally(() => { if (!cancelled) setOpening(false); });
    return () => {
      cancelled = true;
      unsubscribe();
      api.close();
    };
  }, [api]);

  const deliver = useCallback(async (message: string): Promise<boolean> => {
    if (!api) return false;
    dispatch({ type: 'sending' });
    try {
      const result = await api.send(message);
      if (result.state) dispatch({ type: 'event', channel: 'agent:state', payload: result.state });
      if (!result.started) {
        dispatch({ type: 'error', message: 'The message was not sent. Try again in a moment.' });
        return false;
      }
      return true;
    } catch (error) {
      dispatch({ type: 'error', message: ipcErrorMessage(error, 'The message could not be sent.') });
      return false;
    }
  }, [api]);

  const send = useCallback(async () => {
    if (!api || !chat.state || chat.approval || chat.qa || !text.trim()) return;
    const message = text;
    // Busy: wait in line (commands cannot wait). Idle: go now, ahead of anything held.
    if (chat.processing) {
      const next = isBesideCommand(message) ? null : enqueueBeside(queue, message);
      if (!next) { dispatch({ type: 'error', message: isBesideCommand(message) ? 'Commands cannot wait. Send it when the chat is idle.' : 'Too many messages are waiting.' }); return; }
      setQueue(next);
      setText('');
      return;
    }
    setText('');
    setHeld(false);
    if (!(await deliver(message))) setText(message);
  }, [api, chat, text, queue, deliver]);

  // The next waiting message goes out when the chat is idle again.
  useEffect(() => {
    const next = nextBesideMessage(queue, chat, held);
    if (next === null) return;
    setQueue(current => current.slice(1));
    void deliver(next).then(ok => { if (!ok) { setQueue(current => [next, ...current]); setHeld(true); } });
  }, [queue, chat, held, deliver]);

  // Stop ends the turn and holds what is waiting until the user sends again or resumes.
  const stop = useCallback(() => { setHeld(true); api?.interrupt(); }, [api]);
  const answer = useCallback((approval: PendingApproval, choice: 'once' | 'always' | 'deny') => {
    api?.approve(approval.id, choice);
    dispatch({ type: 'answered' });
  }, [api]);

  return {
    chat, messages: besideMessages(chat), opening, text, setText,
    // While the chat works a message may still be written: it waits in line.
    canSend: !!chat.state && !chat.approval && !chat.qa && text.trim().length > 0 && (!chat.processing || !isBesideCommand(text)),
    send, stop, answer,
    queue, held,
    removeQueued: (index: number) => setQueue(current => current.filter((_, position) => position !== index)),
    resume: () => setHeld(false),
  };
}

export type LiveChatController = ReturnType<typeof useLiveChat>;
