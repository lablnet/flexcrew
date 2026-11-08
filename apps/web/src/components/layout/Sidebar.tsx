import { useMemo } from 'react';
import { MessageSquarePlus, Search } from 'lucide-react';
import { ConfirmDialog, ContextMenu, EmptyState, ModeSelect, SessionRow, Skeleton, partitionSessions } from '@flexcrew/ui';
import type { ChatListApi } from '../../hooks/useChatList.js';
import type { useSidebar } from '../../hooks/useSidebar.js';
import { WEB_AGENT_MODES, type WebAgentMode } from '../../lib/modes.js';

interface SidebarProps {
  list: ChatListApi;
  sidebar: ReturnType<typeof useSidebar>;
  activeChatId: string | undefined;
  mode: WebAgentMode;
  onModeChange: (mode: WebAgentMode) => void;
  email: string | undefined;
  onNewChat: () => void;
  onOpenChat: (id: string) => void;
}

/**
 * Presentational session sidebar matching Desktop's SessionSidebar:
 * mode dropdown + new chat button on top, search, date-grouped chats (Pinned, Today, Yesterday, ...).
 */
export function Sidebar({
  list,
  sidebar,
  activeChatId,
  mode,
  onModeChange,
  email,
  onNewChat,
  onOpenChat,
}: SidebarProps) {
  const partitioned = useMemo(() => {
    const mapped = list.chats.map((chat) => ({ ...chat, name: chat.id }));
    return partitionSessions(mapped, activeChatId);
  }, [list.chats, activeChatId]);

  const row = (chat: (typeof list.chats)[number], hidePinIcon = false) => (
    <SessionRow
      key={chat.id}
      title={chat.title}
      active={chat.id === activeChatId}
      pinned={chat.pinned}
      hidePinIcon={hidePinIcon}
      snippet={chat.snippet}
      status={chat.leaseOwner ? { tone: 'running', label: 'Open on your desktop' } : undefined}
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
    <aside className="flex h-full w-64 shrink-0 flex-col border-r border-white/[0.06] bg-surface-sidebar">
      <div className="flex items-center justify-between gap-2 px-3 pb-2 pt-3">
        <div className="min-w-0 flex-1">
          <ModeSelect value={mode} options={WEB_AGENT_MODES} onChange={onModeChange} />
        </div>
        <button
          type="button"
          onClick={onNewChat}
          aria-label="New chat"
          title="New chat (⇧⌘N)"
          className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.04] text-subtle-light transition hover:bg-white/[0.1] hover:text-white"
        >
          <MessageSquarePlus className="h-4 w-4" />
        </button>
      </div>

      <div className="px-3 pb-2">
        <label className="relative block">
          <span className="sr-only">Search chats</span>
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-subtle" />
          <input
            value={list.query}
            onChange={(event) => list.setQuery(event.target.value)}
            placeholder="Search chats"
            className="w-full rounded-lg border border-white/[0.08] bg-surface-input py-1.5 pl-8 pr-2 text-xs text-white outline-none placeholder:text-subtle-dim focus:border-brand"
          />
        </label>
      </div>

      <nav aria-label="Chats" className="min-h-0 flex-1 overflow-y-auto px-2 py-1">
        {list.loading && !list.chats.length ? <Skeleton /> : null}
        {list.error && <p role="alert" className="px-2 py-1 text-xs text-red-400">{list.error}</p>}
        {!list.loading && !list.chats.length && (
          <EmptyState compact title={list.query ? 'No matches' : 'No chats yet'} hint={list.query ? 'Try different words.' : 'Start a new chat to begin.'} />
        )}

        {partitioned.pinned.length > 0 && (
          <div className="mb-2">
            <p className="m-0 px-2 pb-1 pt-1 text-2xs font-medium uppercase tracking-wide text-subtle-dim">Pinned</p>
            {partitioned.pinned.map((chat) => row(chat, true))}
          </div>
        )}

        {partitioned.groups.map((group) => (
          <div key={group.label} className="mb-2">
            <p className="m-0 px-2 pb-1 pt-1 text-2xs font-medium uppercase tracking-wide text-subtle-dim">{group.label}</p>
            {group.items.map((chat) => row(chat))}
          </div>
        ))}
      </nav>

      {email && (
        <div className="border-t border-white/[0.06] px-3 py-2">
          <span className="block truncate text-2xs text-subtle-dim" title={email}>{email}</span>
        </div>
      )}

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
