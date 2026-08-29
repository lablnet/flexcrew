import { useCallback, useMemo, useState } from 'react';
import type { SessionMeta } from '@flexcrew/core/types/session.js';
import type { CoworkProject } from '@flexcrew/core/types/cowork.js';
import {
  archiveAllTargets, filterHistory, historyCounts, MODE_LABELS, pluralChats, restoreAllTargets, selectionTargets, sessionTabFor,
  confirmCopy, type ConfirmKind, type HistoryMode, type HistoryStatus,
} from '../lib/chatHistory.js';
import { sessionTitle } from '../lib/sessionTitle.js';
import { useChatTitles } from './useChatTitles.js';
import { useSessionContentSearch } from './useSessionContentSearch.js';

export interface ChatHistoryActions {
  /** Each resolves to an error message, or null on success. */
  pin: (name: string, pinned: boolean) => Promise<string | null>;
  archive: (name: string, archived: boolean) => Promise<string | null>;
  archiveMany: (names: string[], archived: boolean) => Promise<{ done: number; failed: number }>;
  removeMany: (names: string[]) => Promise<{ deleted: number; failed: Array<{ name: string; message: string }> }>;
}

export interface ChatHistoryOptions extends ChatHistoryActions {
  sessions: SessionMeta[];
  coworkProjects: CoworkProject[];
  activeSession: string;
  /** The agent is working, so the open chat can't be deleted. */
  deleteBlocked: boolean;
  /** Opens a chat (switching to its mode) and leaves Settings. */
  onOpenChat: (name: string) => void;
  /** Reloads the chat list, for example after importing chats. */
  onImported: () => Promise<void> | void;
}

export type HistoryConfirm = { kind: ConfirmKind; names: string[] } | null;

/** State and behaviour for Settings → Chat history: filters, selection, single and bulk actions, confirmations. */
export function useChatHistory(options: ChatHistoryOptions) {
  const { sessions, coworkProjects, activeSession, deleteBlocked, pin, archive, archiveMany, removeMany, onOpenChat } = options;
  const { titleFor } = useChatTitles();
  const [status, setStatus] = useState<HistoryStatus>('all');
  const [mode, setMode] = useState<HistoryMode>('all');
  const [query, setQuery] = useState('');
  const [selectedRaw, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [confirm, setConfirm] = useState<HistoryConfirm>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  /** A failed single-row action (pin/archive), shown above the list. */
  const [actionError, setActionError] = useState<string | null>(null);

  const display = useCallback((name: string) => titleFor(name, sessionTitle(name, coworkProjects)), [titleFor, coworkProjects]);
  const content = useSessionContentSearch(query);
  const snippets = useMemo(() => new Map(content.hits.map(hit => [hit.name, hit.snippet] as const)), [content.hits]);

  const visible = useMemo(
    () => filterHistory(sessions, { status, mode, query }, s => display(s.name), new Set(snippets.keys())),
    [sessions, status, mode, query, display, snippets],
  );
  const counts = useMemo(() => historyCounts(sessions), [sessions]);

  // Selection only ever applies to rows you can see, so a filter change can't leave hidden chats selected.
  const selected = useMemo(() => new Set(visible.filter(s => selectedRaw.has(s.name)).map(s => s.name)), [visible, selectedRaw]);
  const allSelected = visible.length > 0 && selected.size === visible.length;

  const rows = useMemo(() => visible.map(session => ({
    session,
    title: display(session.name),
    modeLabel: MODE_LABELS[sessionTabFor(session.name)],
    snippet: query.trim() ? snippets.get(session.name) : undefined,
    selected: selected.has(session.name),
    isActive: session.name === activeSession,
  })), [visible, display, snippets, query, selected, activeSession]);

  const toggleSelect = (name: string) => setSelected(previous => {
    const next = new Set(previous);
    if (next.has(name)) next.delete(name); else next.add(name);
    return next;
  });
  const toggleSelectAll = () => setSelected(allSelected ? new Set() : new Set(visible.map(s => s.name)));
  const clearSelection = () => setSelected(new Set());

  const archiveAllNames = useMemo(() => archiveAllTargets(visible, activeSession), [visible, activeSession]);
  const restoreAllNames = useMemo(() => restoreAllTargets(visible), [visible]);
  const selectedArchiveNames = useMemo(() => selectionTargets('archive', visible, selected), [visible, selected]);
  const selectedRestoreNames = useMemo(() => selectionTargets('restore', visible, selected), [visible, selected]);
  // The open chat can't be deleted while the agent is working in it, so a bulk delete leaves it out
  // (single-row Delete is disabled for the same reason).
  const selectedDeleteNames = useMemo(
    () => selectionTargets('delete', visible, selected).filter(name => !(deleteBlocked && name === activeSession)),
    [visible, selected, deleteBlocked, activeSession],
  );
  const deleteSkipsOpenChat = deleteBlocked && selected.has(activeSession);

  const reportArchive = (result: { done: number; failed: number }, verb: string) => {
    setNotice(`${verb} ${pluralChats(result.done)}${result.failed ? `. ${pluralChats(result.failed)} couldn't be updated.` : '.'}`);
  };

  /** Archive/restore a selection immediately (reversible, so no confirmation). */
  const applyToSelection = async (archived: boolean) => {
    const names = archived ? selectedArchiveNames : selectedRestoreNames;
    if (!names.length) return;
    setBusy(true); setError(null); setActionError(null);
    try {
      reportArchive(await archiveMany(names, archived), archived ? 'Archived' : 'Restored');
      clearSelection();
    } catch (failure) {
      setActionError(failure instanceof Error ? failure.message : 'Could not update the selected chats.');
    } finally {
      setBusy(false);
    }
  };

  /** Pin/archive a single chat; a failure is shown instead of being lost. */
  const runSingle = async (action: Promise<string | null>) => {
    setActionError(null);
    const failure = await action;
    if (failure) setActionError(failure);
  };

  const askArchiveAll = () => { setError(null); setConfirm({ kind: 'archive-all', names: archiveAllNames }); };
  const askRestoreAll = () => { setError(null); setConfirm({ kind: 'restore-all', names: restoreAllNames }); };
  const askDelete = (names: string[]) => { setError(null); setConfirm({ kind: 'delete', names }); };
  const cancelConfirm = () => { if (!busy) { setConfirm(null); setError(null); } };

  const runConfirm = async () => {
    if (!confirm) return;
    setBusy(true); setError(null);
    try {
      if (confirm.kind === 'delete') {
        const result = await removeMany(confirm.names);
        if (result.failed.length) {
          setError(`${pluralChats(result.failed.length)} couldn't be deleted: ${result.failed[0]!.message}`);
          setNotice(result.deleted ? `Deleted ${pluralChats(result.deleted)}.` : null);
          return;
        }
        setNotice(`Deleted ${pluralChats(result.deleted)}.`);
      } else {
        reportArchive(await archiveMany(confirm.names, confirm.kind === 'archive-all'), confirm.kind === 'archive-all' ? 'Archived' : 'Restored');
      }
      clearSelection();
      setConfirm(null);
    } finally { setBusy(false); }
  };

  return {
    // filters
    status, setStatus, mode, setMode, query, setQuery, searchLoading: content.loading,
    // data
    rows, counts, deleteBlocked, activeSession,
    // selection
    selectedCount: selected.size, allSelected, toggleSelect, toggleSelectAll, clearSelection,
    selectedArchiveCount: selectedArchiveNames.length, selectedRestoreCount: selectedRestoreNames.length, selectedDeleteNames,
    // actions
    archiveAllCount: archiveAllNames.length, restoreAllCount: restoreAllNames.length,
    applyToSelection, askArchiveAll, askRestoreAll, askDelete,
    openChat: onOpenChat,
    togglePin: (name: string, pinned: boolean) => runSingle(pin(name, pinned)),
    setArchived: (name: string, archived: boolean) => runSingle(archive(name, archived)),
    actionError, dismissActionError: () => setActionError(null), deleteSkipsOpenChat,
    // confirm / feedback
    confirm, confirmCopy: confirm ? confirmCopy(confirm.kind, confirm.names.length, confirm.names.slice(0, 5).map(display)) : null, runConfirm, cancelConfirm, busy, error, notice, dismissNotice: () => setNotice(null),
  };
}
