import { NO_SESSION_ACTIVITY, sessionIndicator, sessionIndicatorTitle, type SessionActivity } from '../../../../shared/sessionActivity.js';
import { AppWindow, Archive, ArchiveRestore, ChevronRight, Folder, Pencil, PanelRight, Pin, PinOff, Search, Trash2, X } from 'lucide-react';
import type { SessionMeta } from '@flexcrew/core/types/session.js';
import type { CoworkProject } from '@flexcrew/core/types/cowork.js';
import { ConfirmDialog, ContextMenu, EmptyState, ModeSelect, SessionRow, type ContextMenuItem } from '@flexcrew/ui';
import { AGENT_MODE_OPTIONS } from './agentModeOptions.js';
import { useSessionSidebar, type SessionMenuIcon } from '../../hooks/useSessionSidebar.js';
import type { OpenChatPlace, ProjectMenuItem } from '../../hooks/useChatProjects.js';
import type { ChatRow } from '../../lib/chatList.js';
import { ChatListHeader } from './ChatListHeader.js';
import type { AgentTab } from '../../lib/navigation.js';
import { CHAT_LIST_WIDTH } from '../../lib/layout/sidePanels.js';

interface SessionSidebarProps {
  sessions: SessionMeta[];
  activeSession: string;
  coworkProjects: CoworkProject[];
  activeTab: 'chat' | 'cowork' | 'code' | 'design' | 'diagram' | 'datahub' | 'finance';
  /** Which chats are working, waiting or finished in the background (dots on their rows). */
  activity?: SessionActivity;
  /** The agent is working, so the open chat can't be deleted. */
  deleteBlocked?: boolean;
  onTabChange: (tab: AgentTab) => void;
  /** Where the open chat works right now: its project is the one the header names. */
  openPlace?: OpenChatPlace;
  onSelect: (name: string) => void;
  /** `keepWorkspace` starts the chat in the open chat's project. */
  onNew: (options?: { keepWorkspace?: boolean }) => void;
  /** Opens the page where Cowork projects are managed. */
  onManageProjects?: () => void;
  /** Each resolves to an error message, or null on success. */
  onPin: (name: string, pinned: boolean) => Promise<string | null>;
  onArchive: (name: string, archived: boolean) => Promise<string | null>;
  onDelete: (name: string) => Promise<string | null>;
}

const MENU_ICONS: Record<SessionMenuIcon, ContextMenuItem['icon']> = {
  rename: Pencil, pin: Pin, unpin: PinOff, archive: Archive, restore: ArchiveRestore, delete: Trash2, beside: PanelRight, window: AppWindow,
};

const sectionLabel = 'm-0 mb-1 px-2.5 text-2xs font-medium text-subtle-dim';

/** The dot a row shows for a chat that is working, waiting for the user or finished in the background. */
function rowStatus(activity: SessionActivity, sessionName: string) {
  const tone = sessionIndicator(activity, sessionName);
  return tone ? { tone, label: sessionIndicatorTitle(activity, sessionName) } : undefined;
}

const toMenuItems = (items: ProjectMenuItem[]): ContextMenuItem[] => items.map(({ run, ...item }) => ({ ...item, onSelect: run }));

/**
 * Chats panel for every mode: the project on top with its chats under it (pinned first, then one
 * list or date groups, forks under the chat they came from), an archive, search across titles and
 * conversation text, and per-chat actions (rename, pin, archive, delete) from a "⋯" button or right-click.
 */
export function SessionSidebar({ sessions, activeSession, coworkProjects, activeTab, activity = NO_SESSION_ACTIVITY, deleteBlocked = false, openPlace, onTabChange, onSelect, onNew, onManageProjects, onPin, onArchive, onDelete }: SessionSidebarProps) {
  const ui = useSessionSidebar({ sessions, activeSession, activeTab, coworkProjects, deleteBlocked, openPlace, onSelect, onNew, onManageProjects, onPin, onArchive, onDelete });
  const { results, projects, view } = ui;
  const { list } = view;

  const row = (session: SessionMeta, options: { snippet?: string; inPinnedSection?: boolean; forks?: SessionMeta[] } = {}) => {
    const { snippet, inPinnedSection = false, forks = [] } = options;
    const expanded = view.forksShown(session.name, forks);
    return (
    <li key={session.name} className="list-none">
      <SessionRow
        branch={projects.onOwnBranch(session.name) ? 'Works on its own branch' : undefined}
        forks={forks.length > 0 ? { count: forks.length, expanded, onToggle: () => view.toggleForks(session.name) } : undefined}
        title={ui.display(session.name)}
        active={session.name === activeSession}
        pinned={session.pinned}
        hidePinIcon={inPinnedSection}
        archived={session.archived}
        snippet={snippet}
        status={rowStatus(activity, session.name)}
        editing={ui.editing === session.name}
        draft={ui.draft}
        onDraftChange={ui.setDraft}
        onCommitEdit={ui.commitEdit}
        onCancelEdit={ui.cancelEdit}
        onSelect={() => onSelect(session.name)}
        onStartEdit={() => ui.startEdit(session.name)}
        onOpenMenu={(x, y) => ui.openMenu(session.name, x, y)}
      />
      {expanded && (
        <ul aria-label={`Chats forked from ${ui.display(session.name)}`} className="m-0 ml-3 mt-0.5 space-y-0.5 border-0 border-l border-solid border-white/[0.08] p-0 pl-1.5">
          {forks.map(fork => row(fork))}
        </ul>
      )}
    </li>
    );
  };
  const rows = (items: ChatRow<SessionMeta>[], inPinnedSection = false) => items.map(item => row(item.session, { inPinnedSection, forks: item.children }));

  const nothingToShow = list.pinned.length === 0 && list.sections.length === 0;

  return (
    <aside style={{ width: CHAT_LIST_WIDTH }} className="flex h-full shrink-0 select-none flex-col overflow-hidden bg-surface-sidebar pt-9 text-subtle-light">
      <div className="flex items-center justify-between gap-2 px-3 pb-2">
        <ModeSelect options={AGENT_MODE_OPTIONS} value={activeTab} onChange={onTabChange} />
        <button type="button" aria-label={ui.searching ? 'Close search' : 'Search chats'} aria-pressed={ui.searching} onClick={ui.toggleSearch}
          className="cursor-pointer rounded-lg border-0 bg-transparent p-1.5 text-subtle transition hover:bg-white/[0.06] hover:text-white">
          {ui.searching ? <X className="h-4 w-4" /> : <Search className="h-4 w-4" />}
        </button>
      </div>

      {ui.searching && (
        <div className="px-3 pb-2">
          <input autoFocus aria-label="Search chats" value={ui.query} onChange={e => ui.setQuery(e.target.value)} placeholder="Search titles and messages"
            className="w-full rounded-lg border border-white/10 bg-surface-input px-3 py-1.5 text-sm text-white outline-none placeholder:text-subtle-dim focus:border-brand/50" />
        </div>
      )}

      <ChatListHeader
        title={projects.header.title}
        detail={projects.header.detail}
        hasSwitcher={projects.header.hasSwitcher}
        switcherOpen={projects.menu !== null}
        onOpenSwitcher={projects.openMenu}
        onOpenViewMenu={view.openMenu}
        onNew={projects.newChat}
      />

      {ui.actionError && (
        <div role="alert" className="mx-3 mb-2 flex items-start gap-2 rounded-lg border border-red-500/25 bg-red-500/[0.06] px-2.5 py-2 text-2xs leading-snug text-subtle-light">
          <span className="min-w-0 flex-1 break-words">{ui.actionError}</span>
          <button type="button" aria-label="Dismiss error" onClick={ui.dismissActionError} className="cursor-pointer border-0 bg-transparent p-0 text-subtle hover:text-white"><X className="h-3.5 w-3.5" /></button>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        {ui.isSearching ? (
          <>
            {results.titleMatches.length > 0 && (
              <section aria-label="Matching chats" className="mb-3">
                <h3 className={sectionLabel}>Chats</h3>
                <ul className="m-0 space-y-0.5 p-0">{results.titleMatches.map(s => row(s))}</ul>
              </section>
            )}
            {results.contentMatches.length > 0 && (
              <section aria-label="Matches in conversations" className="mb-3">
                <h3 className={sectionLabel}>In conversations</h3>
                <ul className="m-0 space-y-0.5 p-0">{results.contentMatches.map(m => row(m.session, { snippet: m.snippet }))}</ul>
              </section>
            )}
            {ui.searchActive && ui.searchLoading && <p role="status" className="m-0 px-2.5 py-2 text-xs text-subtle-dim">Searching conversations…</p>}
            {!ui.searchLoading && results.titleMatches.length === 0 && results.contentMatches.length === 0 && (
              <EmptyState compact title="No matching chats" hint={ui.searchActive ? 'Nothing in titles or messages matches.' : 'Type at least 2 characters to search message text.'} />
            )}
          </>
        ) : (
          <>
            {list.pinned.length > 0 && (
              <section aria-label="Pinned" className="mb-3">
                <h3 className={`${sectionLabel} flex items-center gap-1`}><Pin className="h-3 w-3" />Pinned</h3>
                <ul className="m-0 space-y-0.5 p-0">{rows(list.pinned, true)}</ul>
              </section>
            )}
            {list.sections.map(section => (
              <section key={section.label ?? 'chats'} aria-label={section.label ?? 'Chats'} className="mb-3">
                {section.label && (
                  <h3 title={section.detail ?? section.label} className={`${sectionLabel} flex min-w-0 items-center gap-1.5`}>
                    {projects.sections && <Folder className="h-3 w-3 shrink-0" />}
                    <span className="min-w-0 truncate">{section.label}</span>
                  </h3>
                )}
                <ul className="m-0 space-y-0.5 p-0">{rows(section.rows)}</ul>
              </section>
            ))}
            {nothingToShow && (
              <EmptyState compact title={projects.narrowed ? 'No chats in this project yet' : `No ${activeTab} chats yet`}
                hint={list.archived.length ? 'Your other chats are in the archive below.' : 'Start one with the + button.'} />
            )}
            {list.archived.length > 0 && (
              <section aria-label="Archived" className="mb-3">
                <button type="button" onClick={view.toggleArchived} aria-expanded={view.showArchived}
                  className="flex w-full cursor-pointer items-center gap-1.5 rounded-lg border-0 bg-transparent px-2.5 py-1.5 text-left text-2xs font-medium text-subtle-dim transition hover:bg-white/[0.05] hover:text-white">
                  <ChevronRight className={`h-3 w-3 transition ${view.showArchived ? 'rotate-90' : ''}`} />
                  <Archive className="h-3 w-3" />Archived ({list.archived.length})
                </button>
                {view.showArchived && <ul className="m-0 mt-1 space-y-0.5 p-0">{list.archived.map(s => row(s))}</ul>}
              </section>
            )}
          </>
        )}
      </div>

      {ui.menu && (
        <ContextMenu
          x={ui.menu.x}
          y={ui.menu.y}
          label="Chat actions"
          onClose={ui.closeMenu}
          items={ui.menuActions.map(({ run, icon, ...action }): ContextMenuItem => ({ ...action, icon: MENU_ICONS[icon], onSelect: run }))}
        />
      )}

      {projects.menu && (
        <ContextMenu x={projects.menu.x} y={projects.menu.y} label="Projects" onClose={projects.closeMenu} items={toMenuItems(projects.menuItems)} />
      )}
      {view.menu && (
        <ContextMenu x={view.menu.x} y={view.menu.y} label="Sort and filter chats" onClose={view.closeMenu} items={toMenuItems(view.menuItems)} />
      )}

      <ConfirmDialog
        open={ui.deleteTarget !== null}
        title="Delete this chat?"
        description={
          <>
            “{ui.deleteTitle}” and its entire history will be permanently deleted. This can’t be undone.
            {ui.isCoworkProjectChat && ' The project and its files are kept; only this conversation is removed.'}
          </>
        }
        confirmLabel="Delete chat"
        destructive
        busy={ui.deleteBusy}
        error={ui.deleteError}
        onConfirm={() => void ui.confirmDelete()}
        onCancel={ui.cancelDelete}
      />
    </aside>
  );
}
