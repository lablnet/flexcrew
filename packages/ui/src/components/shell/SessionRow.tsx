import { ChevronDown, GitBranch, GitMerge, GitPullRequest, GitPullRequestClosed, GitPullRequestDraft, MoreHorizontal, Pin } from 'lucide-react';
import { cn } from '@lablnet/ui';
import type { PullRequestBadgeState } from '@flexcrew/core/services/git/chatPullRequestSummary.js';

export interface SessionPullRequestBadge {
  /** The state worth attention most (an open one before a merged one). */
  state: PullRequestBadgeState;
  /** What a screen reader and the tooltip say: every pull request of the chat. */
  label: string;
  /** How many pull requests the chat has; the number shows beside the icon when more than one. */
  count?: number;
}

interface SessionRowProps {
  title: string;
  active: boolean;
  pinned?: boolean;
  /** Hide the pin icon (the row already sits under a "Pinned" heading). */
  hidePinIcon?: boolean;
  archived?: boolean;
  /** Excerpt shown under the title for content-search results. */
  snippet?: string;
  /** What the chat is doing when it is not just idle: a dot at the end of the row, named for screen readers. */
  status?: { tone: 'running' | 'waiting' | 'finished'; label: string };
  /** The chat works on a branch of its own: a branch icon with this text as its name. */
  branch?: string;
  /** Last known pull-request state, supplied by the host. */
  pullRequest?: SessionPullRequestBadge;
  /** Chats forked from this one are listed under it: a button shows or hides them. */
  forks?: { count: number; expanded: boolean; onToggle: () => void };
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
const PR_ICONS = {
  open: { Icon: GitPullRequest, color: 'text-emerald-400' },
  draft: { Icon: GitPullRequestDraft, color: 'text-subtle' },
  merged: { Icon: GitMerge, color: 'text-purple-400' },
  closed: { Icon: GitPullRequestClosed, color: 'text-red-400' },
};

function PullRequestBadge({ state, label, count }: SessionPullRequestBadge) {
  const { Icon, color } = PR_ICONS[state];
  const several = typeof count === 'number' && count > 1;
  return (
    <span role="img" aria-label={label} title={label} data-pr-count={count ?? 1} className={cn('flex shrink-0 items-center gap-0.5', color)}>
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {several && <span aria-hidden="true" className="text-[11px] font-medium leading-none tabular-nums">{count > 99 ? '99+' : count}</span>}
    </span>
  );
}

/** One chat in the list: click to open, double-click to rename, "⋯" or right-click for more. */
export function SessionRow({ title, active, pinned, hidePinIcon, archived, snippet, status, branch, pullRequest, forks, editing, draft, onDraftChange, onCommitEdit, onCancelEdit, onSelect, onStartEdit, onOpenMenu }: SessionRowProps) {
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
        className="w-full rounded-lg border border-brand/50 bg-surface-input px-2.5 py-1.5 text-[0.8125rem] text-white outline-none"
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
          'flex w-full cursor-pointer flex-col items-stretch rounded-lg border-0 py-2 pl-2.5 text-left transition',
          forks ? 'pr-14' : 'pr-8',
          active ? 'bg-white/[0.08] text-white' : 'bg-transparent text-subtle-light hover:bg-white/[0.05] hover:text-white',
          archived && !active && !snippet && 'opacity-70',
        )}
      >
        <span className="flex items-center gap-1.5">
          {pinned && !hidePinIcon && <Pin className="h-3 w-3 shrink-0 text-subtle" aria-label="Pinned" />}
          {pullRequest && <PullRequestBadge {...pullRequest} />}
          {branch && (
            <span role="img" aria-label={branch} title={branch} className="flex shrink-0 text-brand-lighter">
              <GitBranch className="h-3.5 w-3.5" />
            </span>
          )}
          <span className="min-w-0 flex-1 truncate text-[0.8125rem]">{title}</span>
          {archived && <span className="shrink-0 text-3xs uppercase tracking-wide text-subtle-dim">Archived</span>}
        </span>
        {snippet && <span className="mt-0.5 line-clamp-2 break-words text-2xs leading-snug text-subtle">{snippet}</span>}
      </button>
      {forks && (
        <button
          type="button"
          aria-expanded={forks.expanded}
          aria-label={`${forks.expanded ? 'Hide' : 'Show'} the ${forks.count === 1 ? 'chat' : `${forks.count} chats`} forked from ${title}`}
          title={forks.expanded ? 'Hide the chats forked from this one' : `Show the chats forked from this one (${forks.count})`}
          onClick={forks.onToggle}
          className="absolute right-7 top-1.5 cursor-pointer rounded-md border-0 bg-transparent p-1 text-subtle transition hover:bg-white/[0.1] hover:text-white"
        >
          <ChevronDown className={cn('h-4 w-4 transition', !forks.expanded && '-rotate-90')} />
        </button>
      )}
      {/* The dot gives its place to the "⋯" button while the row is pointed at or focused. */}
      {status && (
        <span role="img" aria-label={status.label} title={status.label}
          className={cn('pointer-events-none absolute right-3 top-[15px] h-1.5 w-1.5 rounded-full transition group-focus-within:opacity-0 group-hover:opacity-0', STATUS_DOT[status.tone])} />
      )}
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
