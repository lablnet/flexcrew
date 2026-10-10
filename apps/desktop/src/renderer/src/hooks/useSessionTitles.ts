import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { SessionMeta } from '@flexcrew/core/types/session.js';
import type { SessionTitlesApi } from '../contexts/SessionTitlesContext.js';
import { clearLegacyChatTitles, readLegacyChatTitles } from '../lib/chatTitles.js';

/**
 * Chat titles backed by the project database. Titles arrive on the session list; renaming goes
 * through the main process and then refreshes the list. Also performs a one-time import of titles
 * from the earlier localStorage-only version of this feature.
 */
export function useSessionTitles(sessions: SessionMeta[], refreshSessions: () => Promise<void>): SessionTitlesApi {
  const titles = useMemo(() => new Map(sessions.map(s => [s.name, s.title ?? ''] as const)), [sessions]);

  const titleFor = useCallback((name: string, fallback: string) => titles.get(name) || fallback, [titles]);

  const has = useCallback((name: string) => titles.has(name), [titles]);

  const rename = useCallback(async (name: string, title: string) => {
    try {
      const ok = await window.agentApi.renameSession(name, title.trim() ? title : null);
      if (ok) await refreshSessions();
      return ok;
    } catch { return false; }
  }, [refreshSessions]);

  // One-time import of legacy local renames, once sessions have loaded.
  const imported = useRef(false);
  useEffect(() => {
    if (imported.current || sessions.length === 0) return;
    imported.current = true;
    const legacy = readLegacyChatTitles();
    const pending = Object.entries(legacy).filter(([name]) => sessions.some(s => s.name === name && !s.title));
    if (Object.keys(legacy).length === 0) return;
    void (async () => {
      const results = await Promise.all(pending.map(([name, title]) => window.agentApi.renameSession(name, title).catch(() => false)));
      // Only discard the local copy once everything importable has been saved.
      if (results.every(Boolean)) clearLegacyChatTitles();
      if (results.some(Boolean)) await refreshSessions();
    })();
  }, [sessions, refreshSessions]);

  return useMemo(() => ({ titleFor, rename, has }), [titleFor, rename, has]);
}
