import { MoreHorizontal, Pin } from 'lucide-react';
import { cn } from '@lablnet/ui';

interface SessionRowProps {
  title: string;
  active: boolean;
  pinned?: boolean;
  /** Hide the pin icon (the row already sits under a "Pinned" heading). */
  hidePinIcon?: boolean;
  archived?: boolean;
  /** Excerpt shown under the title for content-search results. */
  snippet?: string;
  /** What the chat is doing when it is not just idle: a dot before the title, named for screen readers. */
  status?: { tone: 'running' | 'waiting' | 'finished'; label: string };
  editing: boolean;
  draft: string;
  onDraftChange: (value: string) => void;
  onCommitEdit: () => void;
  onCancelEdit: () => void;
  onSelect: () => void;
  onStartEdit: () => void;
  /** Opens the row menu at viewport coordinates (button corner or right-click point). */
  onOpenMenu: (x: number, y: number) => void;
}

const STATUS_DOT = { running: 'animate-pulse bg-emerald-400', waiting: 'bg-amber-400', finished: 'bg-sky-400' } as const;

/** One chat in the list: click to open, double-click to rename, "⋯" or right-click for more. */
export function SessionRow({ title, active, pinned, hidePinIcon, archived, snippet, status, editing, draft, onDraftChange, onCommitEdit, onCancelEdit, onSelect, onStartEdit, onOpenMenu }: SessionRowProps) {
  if (editing) {
    return (
      <input
        autoFocus
        value={draft}
        aria-label="Chat title"
        maxLength={80}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => onDraftChange(e.target.value)}
        onBlur={onCommitEdit}
        onKeyDown={(e) => { if (e.key === 'Enter') onCommitEdit(); else if (e.key === 'Escape') onCancelEdit(); }}
        className="w-full rounded-lg border border-brand/50 bg-surface-input px-2.5 py-1.5 text-[13px] text-white outline-none"
      />
    );
  }
  return (
    <div className="group relative" onContextMenu={(e) => { e.preventDefault(); onOpenMenu(e.clientX, e.clientY); }}>
      <button
        type="button"
        onClick={onSelect}
        onDoubleClick={onStartEdit}
        aria-current={active ? 'true' : undefined}
        title={`${title}\nDouble-click to rename · right-click for more`}
        className={cn(
          'flex w-full cursor-pointer flex-col items-stretch rounded-lg border-0 py-2 pl-2.5 pr-8 text-left transition',
          active ? 'bg-white/[0.08] text-white' : 'bg-transparent text-subtle-light hover:bg-white/[0.05] hover:text-white',
          archived && !active && !snippet && 'opacity-70',
        )}
      >
        <span className="flex items-center gap-1.5">
          {status && (
            <span role="img" aria-label={status.label} title={status.label}
              className={cn('h-1.5 w-1.5 shrink-0 rounded-full', STATUS_DOT[status.tone])} />
          )}
          {pinned && !hidePinIcon && <Pin className="h-3 w-3 shrink-0 text-subtle" aria-label="Pinned" />}
          <span className="flex-1 truncate text-[13px]">{title}</span>
          {archived && <span className="shrink-0 text-3xs uppercase tracking-wide text-subtle-dim">Archived</span>}
        </span>
        {snippet && <span className="mt-0.5 line-clamp-2 break-words text-2xs leading-snug text-subtle">{snippet}</span>}
      </button>
      <button
        type="button"
        aria-label={`Options for ${title}`}
        aria-haspopup="menu"
        onClick={(e) => { const rect = e.currentTarget.getBoundingClientRect(); onOpenMenu(rect.left, rect.bottom + 4); }}
        className="absolute right-1 top-1.5 cursor-pointer rounded-md border-0 bg-transparent p-1 text-subtle opacity-0 transition hover:bg-white/[0.1] hover:text-white focus-visible:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100"
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>
    </div>
  );
}
