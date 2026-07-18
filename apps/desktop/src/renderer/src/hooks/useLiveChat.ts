import { useCallback, useEffect, useReducer, useState } from 'react';
import type { DesktopAgentState } from '../../../shared/types/index.js';
import type { PendingApproval } from '../../../shared/types/approval.js';
import { BESIDE_IDLE, besideMessages, canSendBeside, reduceBeside, type BesideChatState } from '../lib/besideChat.js';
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

  useEffect(() => {
    dispatch({ type: 'reset' });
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

  const send = useCallback(async () => {
    if (!api || !canSendBeside(chat, text)) return;
    const message = text;
    setText('');
    dispatch({ type: 'sending' });
    try {
      const result = await api.send(message);
      if (result.state) dispatch({ type: 'event', channel: 'agent:state', payload: result.state });
      if (!result.started) dispatch({ type: 'error', message: 'The message was not sent. Try again in a moment.' });
    } catch (error) {
      setText(message);
      dispatch({ type: 'error', message: ipcErrorMessage(error, 'The message could not be sent.') });
    }
  }, [api, chat, text]);

  const stop = useCallback(() => api?.interrupt(), [api]);
  const answer = useCallback((approval: PendingApproval, choice: 'once' | 'always' | 'deny') => {
    api?.approve(approval.id, choice);
    dispatch({ type: 'answered' });
  }, [api]);

  return { chat, messages: besideMessages(chat), opening, text, setText, canSend: canSendBeside(chat, text), send, stop, answer };
}

export type LiveChatController = ReturnType<typeof useLiveChat>;
