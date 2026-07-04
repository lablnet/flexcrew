import { useCallback, useEffect, useState } from 'react';
import type { Chat } from '../lib/types.js';
import { useApi } from './useApi.js';
import { errorMessage, useLoader } from './useAsync.js';

export interface ChatListApi {
  chats: Chat[];
  loading: boolean;
  error: string | null;
  /** Search text; non-empty switches the list to full-text results. */
  query: string;
  setQuery: (value: string) => void;
  refresh: () => Promise<void>;
  patch: (id: string, patch: Partial<Pick<Chat, 'title' | 'pinned' | 'archived'>>) => Promise<void>;
  remove: (id: string) => Promise<void>;
  /** Updates a chat's title locally (e.g. when the server auto-titles it). */
  setTitleLocal: (id: string, title: string) => void;
}

/** Sidebar chat list: loading, debounced search, pin/archive/rename/delete with the server as source of truth. */
export function useChatList(): ChatListApi {
  const api = useApi();
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query.trim()), 250);
    return () => clearTimeout(timer);
  }, [query]);

  const { data, loading, error, reload, setData } = useLoader(() => api.listChats({ q: debounced || undefined }), [api, debounced]);
  const chats = data ?? [];

  const patch = useCallback(async (id: string, change: Partial<Pick<Chat, 'title' | 'pinned' | 'archived'>>) => {
    setActionError(null);
    try { await api.updateChat(id, change); await reload(); } catch (e) { setActionError(errorMessage(e)); }
  }, [api, reload]);

  const remove = useCallback(async (id: string) => {
    setActionError(null);
    try { await api.deleteChat(id); await reload(); } catch (e) { setActionError(errorMessage(e)); }
  }, [api, reload]);

  const setTitleLocal = useCallback((id: string, title: string) => {
    setData((data ?? []).map((chat) => (chat.id === id ? { ...chat, title } : chat)));
  }, [data, setData]);

  return { chats, loading, error: actionError ?? error, query, setQuery, refresh: reload, patch, remove, setTitleLocal };
}
