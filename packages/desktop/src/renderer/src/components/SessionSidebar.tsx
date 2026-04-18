import { Plus, MessageSquare, FolderOpen, Sparkles } from 'lucide-react';
import type { SessionMeta } from '@agentbuild/core/types/session.js';
import { cn } from '../lib/cn.js';

interface SessionSidebarProps {
  sessions: SessionMeta[];
  activeSession: string;
  projectRoot: string;
  onSelect: (name: string) => void;
  onNew: () => void;
  onPickProject: () => void;
}

function formatRelativeTime(iso: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function sessionTitle(name: string): string {
  return name.replace(/-/g, ' ').replace(/_/g, ' ');
}

export function SessionSidebar({
  sessions,
  activeSession,
  projectRoot,
  onSelect,
  onNew,
  onPickProject,
}: SessionSidebarProps) {
  const projectName = projectRoot.split('/').filter(Boolean).pop() || projectRoot;

  return (
    <aside className="flex h-full w-72 shrink-0 flex-col border-r border-white/[0.06] bg-surface-900">
      <div className="border-b border-white/[0.06] px-4 py-5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-accent-500 to-violet-600 shadow-lg shadow-accent-500/20">
            <Sparkles className="h-4.5 w-4.5 text-white" />
          </div>
          <div>
            <h1 className="text-sm font-semibold tracking-tight text-white">AgentBuild</h1>
            <p className="text-xs text-muted">Desktop</p>
          </div>
        </div>
      </div>

      <div className="px-3 py-3">
        <button
          type="button"
          onClick={onNew}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-accent-500 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-accent-400 active:scale-[0.98]"
        >
          <Plus className="h-4 w-4" />
          New chat
        </button>
      </div>

      <div className="px-4 pb-2">
        <p className="text-[10px] font-semibold uppercase tracking-widest text-muted/70">Sessions</p>
      </div>

      <nav className="flex-1 overflow-y-auto px-2 pb-3">
        {sessions.length === 0 ? (
          <p className="px-3 py-6 text-center text-xs text-muted">No saved sessions yet</p>
        ) : (
          <ul className="space-y-0.5">
            {sessions.map((session) => {
              const active = session.name === activeSession;
              return (
                <li key={session.name}>
                  <button
                    type="button"
                    onClick={() => onSelect(session.name)}
                    className={cn(
                      'group flex w-full flex-col rounded-xl px-3 py-2.5 text-left transition',
                      active
                        ? 'bg-white/[0.08] ring-1 ring-white/[0.08]'
                        : 'hover:bg-white/[0.04]'
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <MessageSquare
                        className={cn(
                          'h-3.5 w-3.5 shrink-0',
                          active ? 'text-accent-300' : 'text-muted group-hover:text-white/60'
                        )}
                      />
                      <span
                        className={cn(
                          'truncate text-sm font-medium',
                          active ? 'text-white' : 'text-white/80'
                        )}
                      >
                        {sessionTitle(session.name)}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-2 pl-5.5">
                      <span className="text-[11px] text-muted">
                        {session.messageCount} msg{session.messageCount !== 1 ? 's' : ''}
                      </span>
                      <span className="text-[11px] text-muted/50">·</span>
                      <span className="text-[11px] text-muted">
                        {formatRelativeTime(session.updatedAt)}
                      </span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </nav>

      <div className="border-t border-white/[0.06] p-3">
        <button
          type="button"
          onClick={onPickProject}
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left transition hover:bg-white/[0.04]"
        >
          <FolderOpen className="h-4 w-4 shrink-0 text-muted" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium text-white/90">{projectName}</p>
            <p className="truncate text-[10px] text-muted">{projectRoot}</p>
          </div>
        </button>
      </div>
    </aside>
  );
}