import { useCallback, useMemo, useState } from 'react';
import type { SessionMeta } from '@flexcrew/core/types/session.js';
import { projectIdFromCoworkSession, type CoworkProject } from '@flexcrew/core/types/cowork.js';
import { filterSessionsForTab } from '@flexcrew/core/utils/sessionNames.js';
import { CHAT_LIST_ORDERS, CHAT_LIST_ORDER_LABELS, buildChatList, showsChildren, type ChatListOrder } from '../lib/chatList.js';
import { readChatListOrder, writeChatListOrder } from '../lib/chatListPrefs.js';
import { useChatProjects, type OpenChatPlace, type ProjectMenuItem } from './useChatProjects.js';
import { mergeSearchResults } from '../lib/sessionSearchResults.js';
import { sessionTitle } from '../lib/sessionTitle.js';
import { useChatTitles } from './useChatTitles.js';
import { useSessionContentSearch } from './useSessionContentSearch.js';

/** Icon names for row-menu actions; the component maps them to actual icons (keeps this hook UI-free). */
import { dispatchAppCommand } from '../lib/appCommands.js';
import { ipcErrorMessage } from '../lib/ipcError.js';

export type SessionMenuIcon = 'rename' | 'pin' | 'unpin' | 'archive' | 'restore' | 'delete' | 'beside' | 'window';

export interface SessionMenuAction {
  id: 'rename' | 'pin' | 'archive' | 'delete' | 'beside' | 'window';
  label: string;
  icon: SessionMenuIcon;
  danger?: boolean;
  disabled?: boolean;
  /** Tooltip, e.g. why an action is disabled. */
  title?: string;
  run: () => void;
}

interface Options {
  sessions: SessionMeta[];
  activeSession: string;
  activeTab: Parameters<typeof filterSessionsForTab>[0];
  coworkProjects: CoworkProject[];
  /** The agent is working: the open chat cannot be deleted right now. */
  deleteBlocked: boolean;
  /** Where the open chat works right now (its project is the one the header names). */
  openPlace?: OpenChatPlace;
  onSelect: (name: string) => void;
  onNew: (options?: { keepWorkspace?: boolean }) => void;
  /** Opens the page where Cowork projects are managed. */
  onManageProjects?: () => void;
  /** Each resolves to an error message, or null on success. */
  onPin: (name: string, pinned: boolean) => Promise<string | null>;
  onArchive: (name: string, archived: boolean) => Promise<string | null>;
  /** Resolves to an error message, or null when the chat was deleted. */
  onDelete: (name: string) => Promise<string | null>;
}

/** State and behaviour for the chats panel: the project header, search, order, forks, inline rename, row menu, delete confirmation, archive visibility. */
export function useSessionSidebar({ sessions, activeSession, activeTab, coworkProjects, deleteBlocked, openPlace, onSelect, onNew, onManageProjects, onPin, onArchive, onDelete }: Options) {
  const { titleFor, rename } = useChatTitles();
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [menu, setMenu] = useState<{ name: string; x: number; y: number } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  /** A failed pin/archive, shown in the panel instead of being lost. */
  const [actionError, setActionError] = useState<string | null>(null);

  const report = async (action: Promise<string | null>) => {
    setActionError(null);
    const failure = await action;
    if (failure) setActionError(failure);
  };

  const display = useCallback((name: string) => titleFor(name, sessionTitle(name, coworkProjects)), [titleFor, coworkProjects]);
  const tabSessions = useMemo(() => filterSessionsForTab(activeTab, sessions), [activeTab, sessions]);
  const projects = useChatProjects({ tab: activeTab, sessions: tabSessions, activeSession, coworkProjects, openPlace, display, onSelect, onNew, onManageProjects });

  const [order, setOrderState] = useState<ChatListOrder>(readChatListOrder);
  const setOrder = useCallback((next: ChatListOrder) => { setOrderState(next); writeChatListOrder(next); }, []);
  const { parentOf } = projects;
  const list = useMemo(
    () => buildChatList(projects.sessions, { activeName: activeSession, order, parentOf, titleOf: display, projects: projects.sections }),
    // `parentOf` is a new function each render, but the record it reads also rebuilds `projects.sessions`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [projects.sessions, projects.sections, activeSession, order, display],
  );

  /** Parents whose forks the user folded away (for as long as the app is open). */
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const forksShown = useCallback(
    (parent: string, children: ReadonlyArray<{ name: string }>) => showsChildren(parent, children, collapsed, activeSession),
    [collapsed, activeSession],
  );
  const toggleForks = useCallback((parent: string) => setCollapsed(current => {
    const next = new Set(current);
    if (!next.delete(parent)) next.add(parent);
    return next;
  }), []);

  const [viewMenu, setViewMenu] = useState<{ x: number; y: number } | null>(null);

  const content = useSessionContentSearch(query);
  const results = useMemo(
    () => mergeSearchResults(tabSessions, s => display(s.name), query, content.hits),
    [tabSessions, display, query, content.hits],
  );
  const isSearching = searching && query.trim().length > 0;

  const toggleSearch = () => { setSearching(value => !value); setQuery(''); };

  const startEdit = useCallback((name: string) => { setEditing(name); setDraft(display(name)); }, [display]);
  const cancelEdit = () => setEditing(null);
  const commitEdit = () => {
    if (editing) void rename(editing, draft === sessionTitle(editing, coworkProjects) ? '' : draft);
    setEditing(null);
  };

  const closeMenu = () => setMenu(null);
  const openMenu = (name: string, x: number, y: number) => setMenu({ name, x, y });

  const menuActions = useMemo((): SessionMenuAction[] => {
    if (!menu) return [];
    const session = sessions.find(s => s.name === menu.name);
    if (!session) return [];
    const isActive = session.name === activeSession;
    const blocked = isActive && deleteBlocked;
    return [
      // Another chat of this kind can be watched beside the open one (read only).
      ...(!isActive && !session.archived && (activeTab === 'code' || activeTab === 'cowork')
        ? [{ id: 'beside' as const, label: 'Show beside this chat', icon: 'beside' as const, run: () => dispatchAppCommand({ type: 'show-chat-beside', chat: session.name }) }]
        : []),
      // A Code or Cowork chat can work in a window of its own (not the one open here; not an archived one).
      ...(!isActive && !session.archived && (activeTab === 'code' || activeTab === 'cowork')
        ? [{ id: 'window' as const, label: 'Open in new window', icon: 'window' as const, run: () => void report(window.agentApi.openChatWindow(session.name).then(() => null, (error: unknown) => ipcErrorMessage(error, 'The window could not be opened.'))) }]
        : []),
      { id: 'rename', label: 'Rename', icon: 'rename', run: () => startEdit(session.name) },
      { id: 'pin', label: session.pinned ? 'Unpin' : 'Pin to top', icon: session.pinned ? 'unpin' : 'pin', run: () => void report(onPin(session.name, !session.pinned)) },
      { id: 'archive', label: session.archived ? 'Restore from archive' : 'Archive', icon: session.archived ? 'restore' : 'archive', run: () => void report(onArchive(session.name, !session.archived)) },
      {
        id: 'delete', label: 'Delete…', icon: 'delete', danger: true, disabled: blocked,
        title: blocked ? 'Stop the current task before deleting this chat.' : undefined,
        run: () => { setDeleteError(null); setDeleteTarget(session.name); },
      },
    ];
  }, [menu, sessions, activeSession, activeTab, deleteBlocked, onPin, onArchive, startEdit]);

  const cancelDelete = () => { if (!deleteBusy) { setDeleteTarget(null); setDeleteError(null); } };
  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteBusy(true); setDeleteError(null);
    const error = await onDelete(deleteTarget);
    setDeleteBusy(false);
    if (error) setDeleteError(error); else setDeleteTarget(null);
  };

  const viewMenuItems: ProjectMenuItem[] = [
    ...CHAT_LIST_ORDERS.map(id => ({ id, label: CHAT_LIST_ORDER_LABELS[id], checked: order === id, run: () => setOrder(id) })),
    { id: 'archived', label: 'Show archived chats', checked: showArchived, separatorBefore: true, run: () => setShowArchived(value => !value) },
  ];

  return {
    // project header
    projects,
    // order and archive menu
    viewMenu, openViewMenu: (x: number, y: number) => setViewMenu({ x, y }), closeViewMenu: () => setViewMenu(null), viewMenuItems,
    // forks under a chat
    forksShown, toggleForks,
    // list
    list, results, isSearching, searchLoading: content.loading, searchActive: content.active, display,
    // search
    searching, query, setQuery, toggleSearch,
    // archive visibility
    showArchived, toggleArchived: () => setShowArchived(value => !value),
    // inline rename
    editing, draft, setDraft, startEdit, commitEdit, cancelEdit,
    // row menu
    menu, openMenu, closeMenu, menuActions,
    actionError, dismissActionError: () => setActionError(null),
    // delete
    deleteTarget, deleteTitle: deleteTarget ? display(deleteTarget) : '', deleteBusy, deleteError, cancelDelete, confirmDelete,
    isCoworkProjectChat: deleteTarget ? !!projectIdFromCoworkSession(deleteTarget) : false,
  };
}
