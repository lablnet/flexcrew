import { Folder, MessageSquarePlus, Search, Settings, LogOut } from 'lucide-react';
import { ConfirmDialog, ContextMenu, EmptyState, SessionRow, SidebarNavItem, Skeleton } from '@flexcrew/ui';
import type { ChatListApi } from '../../hooks/useChatList.js';
import type { useSidebar } from '../../hooks/useSidebar.js';

interface SidebarProps {
  list: ChatListApi;
  sidebar: ReturnType<typeof useSidebar>;
  activeChatId: string | undefined;
  section: 'chat' | 'workspaces' | 'settings';
  email: string | undefined;
  onNewChat: () => void;
  onOpenChat: (id: string) => void;
  onNavigate: (path: string) => void;
  onSignOut: () => void;
}

/** Presentational sidebar: chat list with search on top, app navigation and account at the bottom. */
export function Sidebar({ list, sidebar, activeChatId, section, email, onNewChat, onOpenChat, onNavigate, onSignOut }: SidebarProps) {
  const pinned = list.chats.filter((chat) => chat.pinned);
  const others = list.chats.filter((chat) => !chat.pinned);

  const row = (chat: (typeof list.chats)[number], hidePinIcon = false) => (
    <SessionRow
      key={chat.id}
      title={chat.title}
      active={section === 'chat' && chat.id === activeChatId}
      pinned={chat.pinned}
      hidePinIcon={hidePinIcon}
      snippet={chat.snippet}
      editing={sidebar.editingId === chat.id}
      draft={sidebar.draft}
      onDraftChange={sidebar.setDraft}
      onCommitEdit={() => void sidebar.commitEdit()}
      onCancelEdit={sidebar.cancelEdit}
      onSelect={() => onOpenChat(chat.id)}
      onStartEdit={() => sidebar.startEdit(chat)}
      onOpenMenu={(x, y) => sidebar.openMenu(chat, x, y)}
    />
  );

  return (
    <aside className="flex h-full w-72 shrink-0 flex-col border-r border-white/[0.06] bg-surface-sidebar">
      <div className="flex items-center justify-between px-4 pb-2 pt-4">
        <span className="text-base font-semibold tracking-tight text-white">FlexCrew</span>
      </div>
      <div className="space-y-2 px-3 pb-2">
        <button type="button" onClick={onNewChat} className="flex w-full cursor-pointer items-center gap-2 rounded-lg border-0 bg-brand px-3 py-2 text-sm font-medium text-brand-on transition hover:bg-brand-hover">
          <MessageSquarePlus className="h-4 w-4" /> New chat
        </button>
        <label className="relative block">
          <span className="sr-only">Search chats</span>
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-subtle" />
          <input
            value={list.query}
            onChange={(event) => list.setQuery(event.target.value)}
            placeholder="Search chats"
            className="w-full rounded-lg border border-white/[0.08] bg-surface-input py-1.5 pl-8 pr-2 text-sm text-white outline-none focus:border-brand"
          />
        </label>
      </div>

      <nav aria-label="Chats" className="min-h-0 flex-1 overflow-y-auto px-2 py-1">
        {list.loading && !list.chats.length ? <Skeleton /> : null}
        {list.error && <p role="alert" className="px-2 py-1 text-xs text-red-400">{list.error}</p>}
        {!list.loading && !list.chats.length && (
          <EmptyState compact title={list.query ? 'No matches' : 'No chats yet'} hint={list.query ? 'Try different words.' : 'Start a new chat to begin.'} />
        )}
        {pinned.length > 0 && <p className="m-0 px-2 pb-1 pt-2 text-2xs font-medium uppercase tracking-wide text-subtle-dim">Pinned</p>}
        {pinned.map((chat) => row(chat, true))}
        {pinned.length > 0 && others.length > 0 && <p className="m-0 px-2 pb-1 pt-3 text-2xs font-medium uppercase tracking-wide text-subtle-dim">Chats</p>}
        {others.map((chat) => row(chat))}
      </nav>

      <div className="space-y-0.5 border-t border-white/[0.06] p-2">
        <SidebarNavItem icon={Folder} label="Workspaces" active={section === 'workspaces'} onClick={() => onNavigate('/workspaces')} />
        <SidebarNavItem icon={Settings} label="Settings" active={section === 'settings'} onClick={() => onNavigate('/settings')} />
        <div className="flex items-center justify-between gap-2 px-2.5 pt-2">
          <span className="min-w-0 truncate text-xs text-subtle" title={email}>{email}</span>
          <button type="button" onClick={onSignOut} aria-label="Sign out" title="Sign out" className="cursor-pointer rounded-md border-0 bg-transparent p-1 text-subtle hover:bg-white/[0.06] hover:text-white">
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>

      {sidebar.menu && <ContextMenu x={sidebar.menu.x} y={sidebar.menu.y} items={sidebar.menuItems} onClose={sidebar.closeMenu} label="Chat actions" />}
      <ConfirmDialog
        open={sidebar.deleting !== null}
        title="Delete this chat?"
        description={<>“{sidebar.deleting?.title}” and all of its messages will be permanently deleted.</>}
        confirmLabel="Delete"
        destructive
        onConfirm={() => void sidebar.confirmDelete()}
        onCancel={sidebar.cancelDelete}
      />
    </aside>
  );
}
