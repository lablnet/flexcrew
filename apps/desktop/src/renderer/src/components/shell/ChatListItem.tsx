import type { SessionMeta } from '@flexcrew/core/types/session.js';
import { SessionRow } from '@flexcrew/ui';
import type { ChatListRows } from '../../hooks/useSessionSidebar.js';

interface ChatListItemProps {
  session: SessionMeta;
  /** What every row shows and does (from `useSessionSidebar`). */
  rows: ChatListRows;
  /** Excerpt under the title, for a match in the conversation. */
  snippet?: string;
  /** The row sits under the "Pinned" heading, so it needs no pin icon. */
  inPinnedSection?: boolean;
  /** Chats forked from this one or started by it as nested chats, listed under it. */
  forks?: SessionMeta[];
}

/** One chat in the list, with the chats forked from it indented under it. */
export function ChatListItem({ session, rows, snippet, inPinnedSection = false, forks = [] }: ChatListItemProps) {
  const row = rows.rowOf(session);
  const expanded = rows.forksShown(session.name, forks);
  return (
    <li className="list-none">
      <SessionRow
        {...row}
        hidePinIcon={inPinnedSection}
        snippet={snippet}
        forks={forks.length > 0 ? { count: forks.length, expanded, onToggle: () => rows.toggleForks(session.name) } : undefined}
      />
      {expanded && (
        <ul aria-label={`Chats under ${row.title}`} className="m-0 ml-3 mt-0.5 space-y-0.5 border-0 border-l border-solid border-white/[0.08] p-0 pl-1.5">
          {forks.map(fork => <ChatListItem key={fork.name} session={fork} rows={rows} />)}
        </ul>
      )}
    </li>
  );
}
