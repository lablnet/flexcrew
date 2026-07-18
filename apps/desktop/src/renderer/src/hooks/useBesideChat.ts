import { useCallback, useEffect, useReducer, useState } from 'react';
import type { PendingApproval } from '../../../shared/types/approval.js';
import { BESIDE_IDLE, besideMessages, canSendBeside, reduceBeside, type BesideChatState } from '../lib/besideChat.js';
import { ipcErrorMessage } from '../lib/ipcError.js';

type Action = { type: 'event'; channel: string; payload: unknown } | { type: 'reset' } | { type: 'error'; message: string } | { type: 'sending' } | { type: 'answered' };

function reducer(current: BesideChatState, action: Action): BesideChatState {
  if (action.type === 'reset') return BESIDE_IDLE;
  if (action.type === 'error') return { ...current, error: action.message, processing: false };
  if (action.type === 'answered') return { ...current, approval: null };
  if (action.type === 'sending') return { ...current, error: null, processing: true };
  return reduceBeside(current, action.channel, action.payload);
}

/**
 * A Code chat shown beside the open one, with its own composer. The host keeps it in its own agent
 * host and streams its events tagged with the chat's name; every call here names the chat too, so
 * nothing can reach the open chat by mistake. `name` is null when no writable chat is shown.
 * Leaving (another chat, pane closed) closes the host's beside slot: a working chat keeps going.
 */
export function useBesideChat(name: string | null) {
  const [chat, dispatch] = useReducer(reducer, BESIDE_IDLE);
  const [opening, setOpening] = useState(false);
  const [text, setText] = useState('');

  useEffect(() => {
    dispatch({ type: 'reset' });
    if (!name) return;
    let cancelled = false;
    const unsubscribe = window.agentApi.onBesideEvent(event => {
      if (event.sessionName === name) dispatch({ type: 'event', channel: event.channel, payload: event.payload });
    });
    setOpening(true);
    window.agentApi.besideOpen(name).then(
      state => { if (!cancelled) dispatch({ type: 'event', channel: 'agent:state', payload: state }); },
      error => { if (!cancelled) dispatch({ type: 'error', message: ipcErrorMessage(error, 'That chat could not be opened here.') }); },
    ).finally(() => { if (!cancelled) setOpening(false); });
    return () => {
      cancelled = true;
      unsubscribe();
      void window.agentApi.besideClose().catch(() => undefined);
    };
  }, [name]);

  const send = useCallback(async () => {
    if (!name || !canSendBeside(chat, text)) return;
    const message = text;
    setText('');
    dispatch({ type: 'sending' });
    try {
      const result = await window.agentApi.besideSend(name, message);
      if (result.state) dispatch({ type: 'event', channel: 'agent:state', payload: result.state });
      if (!result.started) dispatch({ type: 'error', message: 'The message was not sent. Try again in a moment.' });
    } catch (error) {
      setText(message);
      dispatch({ type: 'error', message: ipcErrorMessage(error, 'The message could not be sent.') });
    }
  }, [name, chat, text]);

  const stop = useCallback(() => { if (name) void window.agentApi.besideInterrupt(name); }, [name]);
  const answer = useCallback((approval: PendingApproval, choice: 'once' | 'always' | 'deny') => {
    if (!name) return;
    void window.agentApi.besideApprove(name, approval.id, choice);
    dispatch({ type: 'answered' });
  }, [name]);

  return { chat, messages: besideMessages(chat), opening, text, setText, canSend: canSendBeside(chat, text), send, stop, answer };
}

export type BesideChatController = ReturnType<typeof useBesideChat>;
