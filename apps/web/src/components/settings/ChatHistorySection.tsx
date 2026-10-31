import { useState } from 'react';
import { Archive, ArchiveRestore, History, Pin, Search, Trash2 } from 'lucide-react';
import { ConfirmDialog, EmptyState, InlineError, SegmentedControl, Skeleton } from '@flexcrew/ui';
import { useWebChatHistory, type HistoryFilter } from '../../hooks/useWebChatHistory.js';

const FILTERS: ReadonlyArray<readonly [HistoryFilter, string]> = [
  ['all', 'All'],
  ['active', 'Active'],
  ['pinned', 'Pinned'],
  ['archived', 'Archived'],
];

/** Settings → Chat history: filter, search, multi-select, and bulk archive/restore/delete. */
export function ChatHistorySection({ onOpenChat }: { onOpenChat: (id: string) => void }) {
  const h = useWebChatHistory();
  const [confirmDelete, setConfirmDelete] = useState(false);

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-4">
        <div className="rounded-2xl bg-brand/10 p-3 ring-1 ring-brand/20">
          <History className="h-6 w-6 text-brand-lighter" />
        </div>
        <div>
          <h2 className="m-0 text-xl font-semibold text-white">Chat history</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage all your conversations across modes ({h.totalCount} total).
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl label="Filter chats" value={h.filter} options={FILTERS} onChange={h.setFilter} />
        <label className="relative min-w-[200px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-subtle" />
          <input
            value={h.query}
            onChange={(e) => h.setQuery(e.target.value)}
            placeholder="Filter by title..."
            className="w-full rounded-lg border border-white/10 bg-surface-input py-1.5 pl-8 pr-3 text-sm text-white outline-none focus:border-brand"
          />
        </label>
      </div>

      {h.selected.size > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand/30 bg-brand/10 px-4 py-2.5 text-xs text-white">
          <span>{h.selected.size} selected</span>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" disabled={h.busy} onClick={() => void h.bulkArchive()}
              className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-white hover:bg-white/10 disabled:opacity-40">
              <Archive className="h-3.5 w-3.5" /> Archive
            </button>
            <button type="button" disabled={h.busy} onClick={() => void h.bulkRestore()}
              className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-white hover:bg-white/10 disabled:opacity-40">
              <ArchiveRestore className="h-3.5 w-3.5" /> Restore
            </button>
            <button type="button" disabled={h.busy} onClick={() => setConfirmDelete(true)}
              className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/15 px-2.5 py-1 text-xs text-red-200 hover:bg-red-500/25 disabled:opacity-40">
              <Trash2 className="h-3.5 w-3.5" /> Delete
            </button>
          </div>
        </div>
      )}

      {h.error && <InlineError message={h.error} />}

      {h.loading ? (
        <Skeleton />
      ) : h.chats.length === 0 ? (
        <EmptyState title="No chats found" hint="Try switching the filter or search query." />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.02]">
          <div className="flex items-center gap-3 border-b border-white/[0.06] px-4 py-2.5 text-xs text-subtle">
            <input
              type="checkbox"
              aria-label="Select all chats"
              checked={h.selected.size === h.chats.length && h.chats.length > 0}
              onChange={h.toggleAll}
              className="accent-brand"
            />
            <span className="flex-1 font-medium">Title</span>
            <span className="hidden w-28 text-right sm:block">Updated</span>
            <span className="w-20 text-right">Actions</span>
          </div>
          <div className="divide-y divide-white/[0.06]">
            {h.chats.map((chat) => (
              <div key={chat.id} className="flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-white/[0.03]">
                <input
                  type="checkbox"
                  aria-label={`Select ${chat.title}`}
                  checked={h.selected.has(chat.id)}
                  onChange={() => h.toggle(chat.id)}
                  className="accent-brand"
                />
                <button
                  type="button"
                  onClick={() => onOpenChat(chat.id)}
                  className="min-w-0 flex-1 cursor-pointer truncate border-0 bg-transparent p-0 text-left text-sm text-white hover:text-brand-lighter"
                  title={chat.title}
                >
                  {chat.title || 'Untitled chat'}
                </button>
                <span className="hidden w-28 shrink-0 text-right text-xs text-subtle-dim sm:block">
                  {new Date(chat.updatedAt).toLocaleDateString()}
                </span>
                <div className="flex w-20 shrink-0 items-center justify-end gap-1">
                  <button
                    type="button"
                    title={chat.pinned ? 'Unpin' : 'Pin'}
                    aria-label={chat.pinned ? 'Unpin chat' : 'Pin chat'}
                    onClick={() => void h.patchOne(chat.id, { pinned: !chat.pinned })}
                    className={`cursor-pointer rounded-md border-0 bg-transparent p-1.5 hover:bg-white/10 ${chat.pinned ? 'text-brand-lighter' : 'text-subtle'}`}
                  >
                    <Pin className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title={chat.archived ? 'Restore' : 'Archive'}
                    aria-label={chat.archived ? 'Restore chat' : 'Archive chat'}
                    onClick={() => void h.patchOne(chat.id, { archived: !chat.archived })}
                    className="cursor-pointer rounded-md border-0 bg-transparent p-1.5 text-subtle hover:bg-white/10 hover:text-white"
                  >
                    {chat.archived ? <ArchiveRestore className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmDelete}
        title={`Delete ${h.selected.size} chat${h.selected.size === 1 ? '' : 's'}?`}
        description="Selected chats and all of their messages will be permanently deleted."
        confirmLabel="Delete"
        destructive
        onConfirm={() => { setConfirmDelete(false); void h.bulkDelete(); }}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  );
}
