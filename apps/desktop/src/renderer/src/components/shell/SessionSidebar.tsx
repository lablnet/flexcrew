import { SquarePen, Search, X } from 'lucide-react';
import type { SessionMeta } from '@flexcrew/core/types/session.js';
import type { CoworkProject } from '@flexcrew/core/types/cowork.js';
import { filterSessionsForTab } from '@flexcrew/core/utils/sessionNames.js';
import { useMemo, useState } from 'react';
import { cn } from '@lablnet/ui';
import { ModeSelect } from './ModeSelect.js';
import { groupByDate } from '../../lib/sessionGroups.js';
import { sessionTitle } from '../../lib/sessionTitle.js';
import { useChatTitles } from '../../hooks/useChatTitles.js';
import type { AgentTab } from '../../lib/navigation.js';
import { EmptyState } from '../ui/EmptyState.js';

interface SessionSidebarProps {
  sessions: SessionMeta[];
  activeSession: string;
  coworkProjects: CoworkProject[];
  activeTab: 'chat' | 'cowork' | 'code' | 'design' | 'diagram' | 'datahub' | 'finance';
  onTabChange: (tab: AgentTab) => void;
  onSelect: (name: string) => void;
  onNew: () => void;
}

/** Chats panel: mode dropdown, search, New chat and a date-grouped list. Double-click a chat to rename it. */
export function SessionSidebar({ sessions, activeSession, coworkProjects, activeTab, onTabChange, onSelect, onNew }: SessionSidebarProps) {
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const { titleFor, rename } = useChatTitles();
  const display = (name: string) => titleFor(name, sessionTitle(name, coworkProjects));

  const groups = useMemo(() => {
    const list = filterSessionsForTab(activeTab, sessions);
    const q = query.trim().toLowerCase();
    return groupByDate(q ? list.filter(s => display(s.name).toLowerCase().includes(q)) : list);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, sessions, query, coworkProjects, titleFor]);

  const startEdit = (name: string) => { setEditing(name); setDraft(display(name)); };
  const commit = () => {
    if (editing) void rename(editing, draft === sessionTitle(editing, coworkProjects) ? '' : draft);
    setEditing(null);
  };

  return (
    <aside className="flex h-full w-64 shrink-0 select-none flex-col overflow-hidden bg-surface-sidebar pt-9 text-subtle-light">
      <div className="flex items-center justify-between gap-2 px-3 pb-2">
        <ModeSelect value={activeTab} onChange={onTabChange} />
        <button type="button" aria-label={searching ? 'Close search' : 'Search chats'} aria-pressed={searching}
          onClick={() => { setSearching(v => !v); setQuery(''); }}
          className="cursor-pointer rounded-lg border-0 bg-transparent p-1.5 text-subtle transition hover:bg-white/[0.06] hover:text-white">
          {searching ? <X className="h-4 w-4" /> : <Search className="h-4 w-4" />}
        </button>
      </div>

      {searching && (
        <div className="px-3 pb-2">
          <input autoFocus aria-label="Search chats" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search chats"
            className="w-full rounded-lg border border-white/10 bg-surface-input px-3 py-1.5 text-sm text-white outline-none placeholder:text-subtle-dim focus:border-brand/50" />
        </div>
      )}

      <div className="px-3 pb-2">
        <button type="button" onClick={onNew}
          className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg border-0 bg-transparent px-2.5 py-1.5 text-left text-[13px] text-white transition hover:bg-white/[0.06]">
          <SquarePen className="h-4 w-4 text-subtle" />New chat
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        {groups.length === 0 ? (
          <EmptyState compact title={query ? 'No matching chats' : `No ${activeTab} chats yet`} hint={query ? 'Try a different word.' : 'Start one with New chat.'} />
        ) : groups.map(group => (
          <section key={group.label} aria-label={group.label} className="mb-3">
            <h3 className="m-0 mb-1 px-2.5 text-2xs font-medium text-subtle-dim">{group.label}</h3>
            <ul className="m-0 space-y-0.5 p-0">
              {group.items.map((session) => {
                const active = session.name === activeSession;
                return (
                  <li key={session.name} className="list-none">
                    {editing === session.name ? (
                      <input autoFocus value={draft} aria-label="Chat title" onChange={e => setDraft(e.target.value)} onBlur={commit}
                        onKeyDown={e => { if (e.key === 'Enter') commit(); else if (e.key === 'Escape') setEditing(null); }}
                        className="w-full rounded-lg border border-brand/50 bg-surface-input px-2.5 py-1.5 text-[13px] text-white outline-none" />
                    ) : (
                      <button type="button" onClick={() => onSelect(session.name)} onDoubleClick={() => startEdit(session.name)}
                        aria-current={active ? 'true' : undefined} title={`${display(session.name)}\nDouble-click to rename`}
                        className={cn('flex w-full cursor-pointer items-center gap-2 rounded-lg border-0 px-2.5 py-2 text-left transition',
                          active ? 'bg-white/[0.08] text-white' : 'bg-transparent text-subtle-light hover:bg-white/[0.05] hover:text-white')}>
                        <span className="flex-1 truncate text-[13px]">{display(session.name)}</span>
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </aside>
  );
}
