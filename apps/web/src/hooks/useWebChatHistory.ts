import { useCallback, useMemo, useState } from 'react';
import type { Chat } from '../lib/types.js';
import { useApi } from './useApi.js';
import { errorMessage, useLoader } from './useAsync.js';

export type HistoryFilter = 'all' | 'active' | 'pinned' | 'archived';

/** State and bulk actions for Settings → Chat history. */
export function useWebChatHistory() {
  const api = useApi();
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const { data, loading, error, reload } = useLoader(async () => {
    const [active, archived] = await Promise.all([
      api.listChats({ archived: false }),
      api.listChats({ archived: true }),
    ]);
    return [...active, ...archived].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  }, [api]);
  const all = data ?? [];

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return all.filter((chat) => {
      if (filter === 'active' && chat.archived) return false;
      if (filter === 'archived' && !chat.archived) return false;
      if (filter === 'pinned' && !chat.pinned) return false;
      if (q && !(chat.title || '').toLowerCase().includes(q)) return false;
      return true;
    });
  }, [all, filter, query]);

  const toggle = useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);

  const toggleAll = useCallback(() => {
    setSelected((prev) => {
      if (prev.size === filtered.length && filtered.length > 0) return new Set();
      return new Set(filtered.map((c) => c.id));
    });
  }, [filtered]);

  const runBulk = useCallback(async (action: (id: string) => Promise<unknown>) => {
    if (selected.size === 0) return;
    setBusy(true);
    setActionError(null);
    try {
      await Promise.all([...selected].map((id) => action(id)));
      setSelected(new Set());
      await reload();
    } catch (e) {
      setActionError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }, [selected, reload]);

  const bulkArchive = useCallback(() => runBulk((id) => api.updateChat(id, { archived: true })), [api, runBulk]);
  const bulkRestore = useCallback(() => runBulk((id) => api.updateChat(id, { archived: false })), [api, runBulk]);
  const bulkDelete = useCallback(() => runBulk((id) => api.deleteChat(id)), [api, runBulk]);

  const patchOne = useCallback(async (id: string, patch: Partial<Pick<Chat, 'pinned' | 'archived'>>) => {
    setActionError(null);
    try { await api.updateChat(id, patch); await reload(); } catch (e) { setActionError(errorMessage(e)); }
  }, [api, reload]);

  return {
    chats: filtered,
    totalCount: all.length,
    loading,
    busy,
    error: actionError ?? error,
    filter,
    setFilter,
    query,
    setQuery,
    selected,
    toggle,
    toggleAll,
    bulkArchive,
    bulkRestore,
    bulkDelete,
    patchOne,
    reload,
  };
}
