import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChatViewListItem, ChatViewSnapshot } from '../../../shared/types/chatView.js';
import { chatToShow, chatViewPollMs } from '../lib/chatView.js';
import { readChatViewChoice, writeChatViewChoice } from '../lib/layout/chatViewStore.js';
import { useLatestRequest } from './useLatestRequest.js';
import { ipcErrorMessage } from '../lib/ipcError.js';

/**
 * Another chat shown beside the open one (read only): which chats are offered, which one is
 * shown, and its recent messages, read again while it works. `active` is false while the pane is
 * not on screen, so nothing is polled for a hidden pane.
 */
export function useChatView(sessionName: string | undefined, active: boolean) {
  const [chats, setChats] = useState<ChatViewListItem[]>([]);
  const [remembered, setRemembered] = useState<string | null>(() => readChatViewChoice(sessionName));
  const [snapshot, setSnapshot] = useState<ChatViewSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shown = chatToShow(chats, remembered);
  // A chat that can be written to is shown live by its own host (`useBesideChat`), not read by polling.
  const live = chats.find(chat => chat.name === shown)?.writable ? shown : null;
  // Only the newest list request, for the chat that is open now, may show its answer.
  const lists = useLatestRequest();
  const working = useRef(false);
  working.current = snapshot?.working ?? false;

  // Another open chat has its own choice.
  useEffect(() => { lists.invalidate(); setRemembered(readChatViewChoice(sessionName)); setSnapshot(null); }, [sessionName, lists]);

  const refreshList = useCallback(async () => {
    const current = lists.begin();
    try {
      const next = await window.agentApi.chatViewList();
      if (current()) setChats(next);
    } catch (e) {
      if (current()) setError(ipcErrorMessage(e, 'The chats could not be listed.'));
    }
  }, [lists]);

  useEffect(() => {
    if (!active) return;
    void refreshList();
    return window.agentApi.onSessionActivity(() => void refreshList());
  }, [active, refreshList, sessionName]);

  useEffect(() => {
    setSnapshot(null);
    if (!active || !shown || live) return;
    let cancelled = false;
    let timer: number | undefined;
    const read = async () => {
      try {
        const next = await window.agentApi.chatViewRead(shown);
        if (cancelled) return;
        setSnapshot(next);
        setError(next ? null : 'That chat is no longer available.');
      } catch (e) {
        if (!cancelled) setError(ipcErrorMessage(e, 'The chat could not be read.'));
      } finally {
        if (!cancelled) { setLoading(false); timer = window.setTimeout(read, chatViewPollMs(working.current)); }
      }
    };
    setLoading(true);
    void read();
    return () => { cancelled = true; if (timer) window.clearTimeout(timer); };
  }, [active, shown, live]);

  const choose = useCallback((target: string | null) => {
    setRemembered(target);
    writeChatViewChoice(sessionName, target);
  }, [sessionName]);

  return { chats, shown, live, snapshot, loading, error, choose };
}

export type ChatViewController = ReturnType<typeof useChatView>;
