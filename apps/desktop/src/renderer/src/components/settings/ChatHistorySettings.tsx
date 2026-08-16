import { Archive, ArchiveRestore, History, MessageSquare, Pin, PinOff, Search, Trash2, X } from 'lucide-react';
import { Button, cn } from '@lablnet/ui';
import { formatRelativeTime } from '@flexcrew/core/utils/dateTime.js';
import { ConfirmDialog, EmptyState, InlineError, SegmentedControl } from '@flexcrew/ui';
import { useChatHistory, type ChatHistoryOptions } from '../../hooks/useChatHistory.js';
import { ChatImportCard } from './ChatImportCard.js';
import { MODE_LABELS, pluralChats, type HistoryMode, type HistoryStatus } from '../../lib/chatHistory.js';

const STATUS_OPTIONS: ReadonlyArray<readonly [HistoryStatus, string]> = [['all', 'All'], ['active', 'Active'], ['pinned', 'Pinned'], ['archived', 'Archived']];
const iconButton = 'cursor-pointer rounded-md border-0 bg-transparent p-1.5 text-subtle transition hover:bg-white/[0.08] hover:text-white disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent';


/** Settings → Chat history: every chat across all modes, with filters, search, selection and bulk actions. */
export function ChatHistorySettings(props: ChatHistoryOptions) {
  const h = useChatHistory(props);
  const hasFilters = h.status !== 'all' || h.mode !== 'all' || h.query.trim() !== '';

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-4">
        <div className="rounded-2xl bg-brand/10 p-3 ring-1 ring-brand/20"><History className="h-6 w-6 text-brand-lighter" /></div>
        <div>
          <h2 className="m-0 text-xl font-semibold text-white">Chat history</h2>
          <p className="mb-0 mt-2 text-sm text-muted-foreground">
            All your chats in one place. Archived chats are hidden from the sidebar but never deleted, and stay searchable.
          </p>
          <p className="mb-0 mt-2 text-xs text-subtle" aria-label="Chat totals">
            {pluralChats(h.counts.total)} · {h.counts.active} active · {h.counts.pinned} pinned · {h.counts.archived} archived
          </p>
        </div>
      </div>

      <ChatImportCard disabled={props.deleteBlocked} onImported={props.onImported} onOpenChat={props.onOpenChat} />

      {h.notice && (
        <div role="status" className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.07] px-4 py-2.5 text-sm text-white">
          <span>{h.notice}</span>
          <button type="button" aria-label="Dismiss message" onClick={h.dismissNotice} className={iconButton}><X className="h-4 w-4" /></button>
        </div>
      )}

      {h.actionError && (
        <div className="space-y-2">
          <InlineError message={h.actionError} />
          <button type="button" onClick={h.dismissActionError} className="cursor-pointer border-0 bg-transparent p-0 text-xs text-subtle underline hover:text-white">Dismiss</button>
        </div>
      )}

      <div className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.02] p-4">
        <div className="flex flex-wrap items-center gap-3">
          <label className="relative min-w-52 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
            <input aria-label="Search chat history" value={h.query} onChange={e => h.setQuery(e.target.value)} placeholder="Search titles and messages"
              className="w-full rounded-lg border border-white/10 bg-surface-input py-2 pl-9 pr-3 text-sm text-white outline-none placeholder:text-subtle-dim focus:border-brand/50" />
          </label>
          <select aria-label="Filter by mode" value={h.mode} onChange={e => h.setMode(e.target.value as HistoryMode)}
            className="rounded-lg border border-white/10 bg-surface-input px-3 py-2 text-sm text-white outline-none">
            <option value="all">All modes</option>
            {Object.entries(MODE_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
          <SegmentedControl label="Filter by status" value={h.status} onChange={h.setStatus} options={STATUS_OPTIONS} />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-3">
          <label className="flex cursor-pointer items-center gap-2 text-sm text-subtle-light">
            <input type="checkbox" checked={h.allSelected} onChange={h.toggleSelectAll} disabled={h.rows.length === 0} aria-label="Select all shown chats" className="h-4 w-4 accent-brand" />
            {h.selectedCount > 0 ? `${h.selectedCount} selected` : 'Select all'}
          </label>
          <div className="flex flex-wrap items-center gap-2">
            {h.selectedCount > 0 && (
              <>
                <Button variant="outline" size="sm" disabled={h.busy || h.selectedArchiveCount === 0} onClick={() => void h.applyToSelection(true)}><Archive className="mr-1.5 h-4 w-4" />Archive ({h.selectedArchiveCount})</Button>
                <Button variant="outline" size="sm" disabled={h.busy || h.selectedRestoreCount === 0} onClick={() => void h.applyToSelection(false)}><ArchiveRestore className="mr-1.5 h-4 w-4" />Restore ({h.selectedRestoreCount})</Button>
                <Button variant="outline" size="sm" disabled={h.busy || h.selectedDeleteNames.length === 0} onClick={() => h.askDelete(h.selectedDeleteNames)} className="text-red-400" title={h.deleteSkipsOpenChat ? 'The open chat is working right now, so it is left out.' : undefined}><Trash2 className="mr-1.5 h-4 w-4" />Delete ({h.selectedDeleteNames.length})</Button>
                <span aria-hidden="true" className="mx-1 h-5 w-px bg-white/10" />
              </>
            )}
            <Button variant="outline" size="sm" disabled={h.busy || h.archiveAllCount === 0} onClick={h.askArchiveAll} title="Pinned chats and the open chat are skipped">Archive all ({h.archiveAllCount})</Button>
            <Button variant="outline" size="sm" disabled={h.busy || h.restoreAllCount === 0} onClick={h.askRestoreAll}>Restore all ({h.restoreAllCount})</Button>
          </div>
        </div>
      </div>

      {h.counts.total === 0 ? (
        <EmptyState icon={MessageSquare} title="No chats yet" hint="Chats you start will be listed here." />
      ) : h.rows.length === 0 ? (
        <EmptyState icon={Search} title="No chats match" hint={h.searchLoading ? 'Searching messages…' : hasFilters ? 'Try a different search or clear the filters.' : undefined} />
      ) : (
        <ul className="m-0 list-none divide-y divide-white/[0.06] overflow-hidden rounded-2xl border border-white/10 bg-white/[0.02] p-0" aria-label="Chats">
          {h.rows.map(({ session, title, modeLabel, snippet, selected, isActive }) => (
            <li key={session.name} className={cn('group flex items-start gap-3 px-4 py-3 transition', selected && 'bg-brand/[0.06]')}>
              <input type="checkbox" checked={selected} onChange={() => h.toggleSelect(session.name)} aria-label={`Select ${title}`} className="mt-1 h-4 w-4 shrink-0 accent-brand" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" onClick={() => h.openChat(session.name)} title="Open this chat"
                    className="max-w-full cursor-pointer truncate rounded border-0 bg-transparent p-0 text-left text-sm font-medium text-white hover:underline">{title}</button>
                  <span className="rounded-full bg-white/[0.06] px-2 py-0.5 text-2xs text-subtle">{modeLabel}</span>
                  {session.pinned && <span className="inline-flex items-center gap-1 text-2xs text-subtle"><Pin className="h-3 w-3" />Pinned</span>}
                  {session.archived && <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-2xs text-amber-300">Archived</span>}
                  {isActive && <span className="rounded-full bg-brand/15 px-2 py-0.5 text-2xs text-brand-lighter">Open now</span>}
                </div>
                <p className="mb-0 mt-0.5 text-xs text-subtle">{formatRelativeTime(session.updatedAt)} · {session.messageCount} message{session.messageCount === 1 ? '' : 's'}</p>
                {snippet && <p className="mb-0 mt-1 line-clamp-2 break-words text-xs text-subtle-light">{snippet}</p>}
              </div>
              <div className="flex shrink-0 items-center gap-0.5">
                <button type="button" aria-label={`Open ${title}`} title="Open" onClick={() => h.openChat(session.name)} className={iconButton}><MessageSquare className="h-4 w-4" /></button>
                <button type="button" aria-label={session.pinned ? `Unpin ${title}` : `Pin ${title}`} title={session.pinned ? 'Unpin' : 'Pin'} onClick={() => void h.togglePin(session.name, !session.pinned)} className={iconButton}>
                  {session.pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
                </button>
                <button type="button" aria-label={session.archived ? `Restore ${title}` : `Archive ${title}`} title={session.archived ? 'Restore from archive' : 'Archive'} onClick={() => void h.setArchived(session.name, !session.archived)} className={iconButton}>
                  {session.archived ? <ArchiveRestore className="h-4 w-4" /> : <Archive className="h-4 w-4" />}
                </button>
                <button type="button" aria-label={`Delete ${title}`} title={isActive && h.deleteBlocked ? 'Stop the current task before deleting this chat.' : 'Delete…'}
                  disabled={isActive && h.deleteBlocked} onClick={() => h.askDelete([session.name])} className={cn(iconButton, 'hover:text-red-400')}>
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={h.confirmCopy !== null}
        title={h.confirmCopy?.title ?? ''}
        description={h.confirmCopy?.description ?? ''}
        confirmLabel={h.confirmCopy?.confirmLabel ?? ''}
        destructive={h.confirmCopy?.destructive}
        busy={h.busy}
        error={h.error}
        onConfirm={() => void h.runConfirm()}
        onCancel={h.cancelConfirm}
      />
    </div>
  );
}
