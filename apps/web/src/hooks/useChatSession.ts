import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { ApiRequestError } from '../lib/api.js';
import { applyRunEvent, initialChatState, statusLine, type ChatState } from '../lib/chatState.js';
import { parseRunEvents } from '../lib/sse.js';
import type { Chat, ChatMessage, Interaction, RunEvent } from '../lib/types.js';
import { useApi } from './useApi.js';
import { errorMessage } from './useAsync.js';

type Action = { type: 'reset'; messages: ChatMessage[] } | { type: 'event'; event: RunEvent } | { type: 'sending' } | { type: 'user'; message: ChatMessage } | { type: 'fail'; message: string };

function reducer(state: ChatState, action: Action): ChatState {
  switch (action.type) {
    case 'reset': return { ...initialChatState, messages: action.messages };
    case 'event': return applyRunEvent(state, action.event);
    case 'sending': return { ...state, processing: true, error: null, streamText: '' };
    case 'user': return state.messages.some((m) => m.id === action.message.id) ? state : { ...state, messages: [...state.messages, action.message] };
    case 'fail': return { ...state, processing: false, streamText: '', error: action.message };
  }
}

export interface ChatSessionApi {
  chat: Chat | null;
  messages: ChatMessage[];
  streamText: string;
  processing: boolean;
  status: string;
  error: string | null;
  loading: boolean;
  /** Sends a message; creates the chat first when there is none. Resolves to the chat id used. */
  send: (text: string, options: { model: string; workspaceId: string | null; attachmentIds?: string[]; mode?: 'chat' | 'code' | 'cowork'; plan?: boolean }) => Promise<string | null>;
  cancel: () => Promise<void>;
  /** Replaces an earlier user message with new text, creating a new version. Resolves to an error message, or null when accepted. */
  edit: (messageId: string, text: string, model: string | null) => Promise<string | null>;
  /** Shows another version of an edited message. Resolves to an error message, or null on success. */
  switchVersion: (forkId: string, index: number) => Promise<string | null>;
  /** Re-reads the chat's settings (title, workspace) from the server. */
  refreshChat: () => Promise<void>;
  /** Reloads the saved conversation from the server (after the server changed it, e.g. a compaction). */
  reloadMessages: () => Promise<void>;
  /** Approvals and questions the running reply is waiting on, and how to answer one. */
  interactions: Interaction[];
  answerInteraction: (interactionId: string, answer: string) => Promise<void>;
  /** Adds a message to the running reply; the agent reads it before its next step. True when it was accepted. */
  steer: (text: string) => Promise<boolean>;
}

interface Options {
  chatId: string | undefined;
  /** Called when the server titles a chat so lists can update without refetching. */
  onTitle: (chatId: string, title: string) => void;
  /** Called after a run changes server-side chat data (new chat, new message). */
  onChanged: () => void;
  /** Called with the new id when a first message creates a chat. */
  onCreated: (chatId: string) => void;
}

/** One conversation: loads history, sends messages, streams run events, re-attaches to a run in progress after reload. */
export function useChatSession({ chatId, onTitle, onChanged, onCreated }: Options): ChatSessionApi {
  const api = useApi();
  const [state, dispatch] = useReducer(reducer, initialChatState);
  const [chat, setChat] = useState<Chat | null>(null);
  const [loading, setLoading] = useState(false);
  const runId = useRef<string | null>(null);
  const stream = useRef<AbortController | null>(null);
  const callbacks = useRef({ onTitle, onChanged, onCreated });
  callbacks.current = { onTitle, onChanged, onCreated };

  const follow = useCallback(async (targetChatId: string, run: string, after: number) => {
    stream.current?.abort();
    const controller = new AbortController();
    stream.current = controller;
    runId.current = run;
    try {
      const response = await api.runEvents(run, after, controller.signal);
      for await (const event of parseRunEvents(response.body!)) {
        if (controller.signal.aborted) return;
        if (event.type === 'title') callbacks.current.onTitle(targetChatId, event.data.title);
        dispatch({ type: 'event', event });
        if (event.type === 'done' || event.type === 'error') { runId.current = null; callbacks.current.onChanged(); }
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      // The server forgot the run (restart or expiry): the saved history is the truth, so reload it.
      if (error instanceof ApiRequestError && error.status === 404) {
        const fresh = await api.getChat(targetChatId).catch(() => null);
        if (fresh) dispatch({ type: 'reset', messages: fresh.messages });
      } else dispatch({ type: 'fail', message: errorMessage(error) });
      runId.current = null;
    }
  }, [api]);

  // Load history whenever the selected chat changes, then re-attach if a reply is still being written.
  useEffect(() => {
    stream.current?.abort();
    runId.current = null;
    if (!chatId) { setChat(null); dispatch({ type: 'reset', messages: [] }); return; }
    let cancelled = false;
    setLoading(true);
    (async () => {
      try {
        const loaded = await api.getChat(chatId);
        if (cancelled) return;
        setChat(loaded.chat);
        dispatch({ type: 'reset', messages: loaded.messages });
        const active = await api.activeRun(chatId);
        if (!cancelled && active) { dispatch({ type: 'sending' }); void follow(chatId, active, 0); }
      } catch (error) {
        if (!cancelled) dispatch({ type: 'fail', message: errorMessage(error) });
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; stream.current?.abort(); };
  }, [api, chatId, follow]);

  const send = useCallback(async (text: string, options: { model: string; workspaceId: string | null; attachmentIds?: string[]; mode?: 'chat' | 'code' | 'cowork'; plan?: boolean }) => {
    dispatch({ type: 'sending' });
    try {
      let id = chatId;
      if (!id) {
        const created = await api.createChat({ model: options.model, workspaceId: options.workspaceId });
        id = created.id;
        callbacks.current.onCreated(id);
      }
      const started = await api.startRun(id, {
        message: text,
        model: options.model,
        ...(options.attachmentIds?.length ? { attachmentIds: options.attachmentIds } : {}),
        ...(options.mode ? { mode: options.mode } : {}),
        ...(options.plan ? { plan: true } : {}),
      });
      dispatch({ type: 'user', message: started.userMessage });
      callbacks.current.onChanged();
      void follow(id, started.runId, 0);
      return id;
    } catch (error) {
      dispatch({ type: 'fail', message: errorMessage(error) });
      return null;
    }
  }, [api, chatId, follow]);

  const cancel = useCallback(async () => {
    if (runId.current) await api.cancelRun(runId.current).catch(() => undefined);
  }, [api]);

  const edit = useCallback(async (messageId: string, text: string, model: string | null): Promise<string | null> => {
    if (!chatId) return 'Open a chat first.';
    dispatch({ type: 'sending' });
    try {
      const started = await api.startRun(chatId, { message: text, ...(model ? { model } : {}), editMessageId: messageId });
      // The server rewound the conversation to before the edited message; show that history plus the new message.
      const fresh = await api.getChat(chatId);
      dispatch({ type: 'reset', messages: fresh.messages });
      dispatch({ type: 'sending' });
      callbacks.current.onChanged();
      void follow(chatId, started.runId, 0);
      return null;
    } catch (error) {
      dispatch({ type: 'fail', message: errorMessage(error) });
      return errorMessage(error);
    }
  }, [api, chatId, follow]);

  const switchVersion = useCallback(async (forkId: string, index: number): Promise<string | null> => {
    if (!chatId) return 'Open a chat first.';
    try {
      dispatch({ type: 'reset', messages: await api.selectVersion(chatId, forkId, index) });
      return null;
    } catch (error) {
      return errorMessage(error);
    }
  }, [api, chatId]);

  const refreshChat = useCallback(async () => {
    if (chatId) setChat((await api.getChat(chatId)).chat);
  }, [api, chatId]);

  const reloadMessages = useCallback(async () => {
    if (!chatId) return;
    const loaded = await api.getChat(chatId);
    setChat(loaded.chat);
    dispatch({ type: 'reset', messages: loaded.messages });
  }, [api, chatId]);

  const answerInteraction = useCallback(async (interactionId: string, answer: string) => {
    if (!runId.current) return;
    try { await api.answerInteraction(runId.current, interactionId, answer); }
    catch (error) { dispatch({ type: 'fail', message: errorMessage(error) }); }
  }, [api]);

  const steer = useCallback(async (text: string): Promise<boolean> => {
    if (!runId.current) return false;
    try { await api.steerRun(runId.current, text); return true; }
    catch (error) { dispatch({ type: 'fail', message: errorMessage(error) }); return false; }
  }, [api]);

  return { steer, edit, switchVersion, refreshChat, reloadMessages, interactions: state.interactions, answerInteraction, chat, messages: state.messages, streamText: state.streamText, processing: state.processing, status: statusLine(state.messages, state.processing), error: state.error, loading, send, cancel };
}
