import { useCallback, useMemo, useState } from 'react';
import type { SessionMeta } from '@flexcrew/core/types/session.js';
import { projectIdFromCoworkSession, type CoworkProject } from '@flexcrew/core/types/cowork.js';
import { filterSessionsForTab } from '@flexcrew/core/utils/sessionNames.js';
import { useChatProjects, type OpenChatPlace } from './useChatProjects.js';
import { useChatListView } from './useChatListView.js';
import { useChatOrganize } from './useChatOrganize.js';
import { useChatPullRequestLists, useChatPullRequests } from './useChatPullRequests.js';
import { useLinkPullRequest } from './useLinkPullRequest.js';
import { sessionModeForName } from '@flexcrew/core/utils/sessionNames.js';
import { pullRequestMenuEntries } from '../lib/chatPullRequests.js';
import { mergeSearchResults } from '../lib/sessionSearchResults.js';
import { sessionTitle } from '../lib/sessionTitle.js';
import { useChatTitles } from './useChatTitles.js';
import { useSessionContentSearch } from './useSessionContentSearch.js';

/** Icon names for row-menu actions; the component maps them to actual icons (keeps this hook UI-free). */
import { dispatchAppCommand } from '../lib/appCommands.js';
import { ipcErrorMessage } from '../lib/ipcError.js';
import { sessionRowStatus, type SessionActivity } from '../../../shared/sessionActivity.js';

export type SessionMenuIcon = 'rename' | 'pin' | 'unpin' | 'archive' | 'restore' | 'delete' | 'beside' | 'window' | 'pull-request' | 'link' | 'group' | 'nest';

export interface SessionMenuAction {
  id: 'rename' | 'pin' | 'archive' | 'delete' | 'beside' | 'window' | 'link-pull-request' | `pull-request-${number}` | 'move-to-group' | 'leave-group' | 'nest-under' | 'unnest';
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
  /** Which chats are working, waiting or finished in the background (dots on their rows). */
  activity: SessionActivity;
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
export function useSessionSidebar({ sessions, activeSession, activeTab, coworkProjects, activity, deleteBlocked, openPlace, onSelect, onNew, onManageProjects, onPin, onArchive, onDelete }: Options) {
  const { titleFor, rename } = useChatTitles();
  const pullRequests = useChatPullRequests(sessions);
  const pullRequestLists = useChatPullRequestLists();
  const linkPullRequest = useLinkPullRequest();
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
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

  const view = useChatListView({ sessions: projects.sessions, activeSession, parentOf: projects.parentOf, groupOf: projects.groupOf, titleOf: display, projects: projects.sections });
  const organize = useChatOrganize({
    sessions: tabSessions, display, placeOf: projects.placeOf, parentOf: projects.parentOf, groupOf: projects.groupOf,
    sameProject: projects.sameProject, applyPlaces: projects.applyPlaces, reportError: message => setActionError(message),
  });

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
      // The chat's pull requests (newest first), and linking one more: a Code chat works in a repository.
      ...pullRequestMenuEntries(pullRequestLists.get(session.name)).map((entry, index) => ({
        id: `pull-request-${index}` as const, label: entry.label, icon: 'pull-request' as const, title: entry.url,
        run: () => void report(window.agentApi.openChatPullRequest(session.name, entry.url).then(() => null, (error: unknown) => ipcErrorMessage(error, 'The pull request could not be opened.'))),
      })),
      ...(!session.archived && (sessionModeForName(session.name) === 'build' || pullRequestLists.has(session.name))
        ? [{ id: 'link-pull-request' as const, label: 'Link pull request…', icon: 'link' as const, run: () => linkPullRequest.open(session.name) }]
        : []),
      ...organize.menuItems(session.name).map(item => ({ ...item, icon: (item.id === 'move-to-group' || item.id === 'leave-group' ? 'group' : 'nest') as SessionMenuIcon })),
      { id: 'rename', label: 'Rename', icon: 'rename', run: () => startEdit(session.name) },
      { id: 'pin', label: session.pinned ? 'Unpin' : 'Pin to top', icon: session.pinned ? 'unpin' : 'pin', run: () => void report(onPin(session.name, !session.pinned)) },
      { id: 'archive', label: session.archived ? 'Restore from archive' : 'Archive', icon: session.archived ? 'restore' : 'archive', run: () => void report(onArchive(session.name, !session.archived)) },
      {
        id: 'delete', label: 'Delete…', icon: 'delete', danger: true, disabled: blocked,
        title: blocked ? 'Stop the current task before deleting this chat.' : undefined,
        run: () => { setDeleteError(null); setDeleteTarget(session.name); },
      },
    ];
  }, [menu, sessions, activeSession, activeTab, deleteBlocked, onPin, onArchive, startEdit, pullRequestLists, organize.menuItems]);

  const cancelDelete = () => { if (!deleteBusy) { setDeleteTarget(null); setDeleteError(null); } };
  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteBusy(true); setDeleteError(null);
    const error = await onDelete(deleteTarget);
    setDeleteBusy(false);
    if (error) setDeleteError(error); else setDeleteTarget(null);
  };

  /** Everything one chat's row shows and does, apart from where it sits in the list. */
  const rowOf = (session: SessionMeta) => ({
    title: display(session.name),
    active: session.name === activeSession,
    pinned: session.pinned,
    archived: session.archived,
    status: sessionRowStatus(activity, session.name),
    branch: projects.onOwnBranch(session.name) ? 'Works on its own branch' : undefined,
    pullRequest: pullRequests.get(session.name),
    editing: editing === session.name,
    draft,
    onDraftChange: setDraft,
    onCommitEdit: commitEdit,
    onCancelEdit: cancelEdit,
    onSelect: () => onSelect(session.name),
    onStartEdit: () => startEdit(session.name),
    onOpenMenu: (x: number, y: number) => openMenu(session.name, x, y),
  });

  return {
    // one chat's row
    rowOf,
    // "Link pull request…" from the row menu
    linkPullRequest,
    // project header
    projects,
    // order, forks and the archive (see `useChatListView`)
    view,
    // list
    results, isSearching, searchLoading: content.loading, searchActive: content.active, display,
    // search
    searching, query, setQuery, toggleSearch,
    // inline rename
    editing, draft, setDraft, startEdit, commitEdit, cancelEdit,
    // row menu
    menu, openMenu, closeMenu, menuActions,
    // "Move to group…" and "Nest under a chat…" (see `useChatOrganize`)
    organize,
    actionError, dismissActionError: () => setActionError(null),
    // delete
    deleteTarget, deleteTitle: deleteTarget ? display(deleteTarget) : '', deleteBusy, deleteError, cancelDelete, confirmDelete,
    isCoworkProjectChat: deleteTarget ? !!projectIdFromCoworkSession(deleteTarget) : false,
  };
}

/** What `ChatListItem` needs from the chats panel to draw a chat and the forks under it. */
export type ChatListRows = Pick<ReturnType<typeof useSessionSidebar>, 'rowOf'> & Pick<ReturnType<typeof useSessionSidebar>['view'], 'forksShown' | 'toggleForks'>;
