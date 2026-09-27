import { MessagesSquare, X } from 'lucide-react';
import { LiveChat } from '../chat/LiveChat.js';
import { PaneWindowButton } from './PaneWindowButton.js';
import type { ChatViewController } from '../../hooks/useChatView.js';
import type { BesideChatController } from '../../hooks/useBesideChat.js';
import { chatViewStatus } from '../../lib/chatView.js';

interface ChatViewPaneProps {
  view: ChatViewController;
  /** The same chat with its own composer; present when the chosen chat can be written to. */
  live: BesideChatController;
  /** Open the shown chat in the main area (it becomes the open chat). */
  onOpenChat: (name: string) => void;
  onClose: () => void;
  onPopOut?: () => void;
  onDockBack?: () => void;
}

/** Another chat of the same kind beside the open one. Read only: replying means opening it. */
export function ChatViewPane({ view, live, onOpenChat, onClose, onPopOut, onDockBack }: ChatViewPaneProps) {
  const { snapshot } = view;
  const writing = !!view.live;
  return (
    <section aria-label="Chat beside" data-docked="true" className="flex h-full min-h-0 flex-col bg-surface-sidebar text-white">
      <div className="pane-header flex min-h-14 shrink-0 flex-wrap items-center gap-x-2.5 gap-y-1.5 py-2 border-b border-white/[0.08] bg-surface-elevated px-4">
        <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-indigo-500/15 text-indigo-300"><MessagesSquare size={17} /></div>
        <div className="min-w-0 flex-1">
          <select aria-label="Chat to show" value={view.shown ?? ''} onChange={event => view.choose(event.target.value || null)}
            className="w-full min-w-0 cursor-pointer truncate rounded-lg border border-white/[0.08] bg-surface-input px-2 py-1 text-xs text-white outline-none focus:border-brand/50">
            <option value="">Choose a chat…</option>
            {view.chats.map(chat => <option key={chat.name} value={chat.name}>{chat.working ? '● ' : ''}{chat.title}</option>)}
          </select>
          <p role="status" className="m-0 mt-0.5 truncate text-[11px] text-subtle">{writing ? (live.chat.error ?? (live.opening ? 'Loading…' : live.chat.processing ? 'Working…' : 'Type below to continue this chat.')) : chatViewStatus(snapshot, view.loading, view.error)}</p>
        </div>
        {(writing ? view.live : snapshot?.name) && (
          <button type="button" onClick={() => onOpenChat((writing ? view.live : snapshot?.name)!)} title="Open this chat in the main area"
            className="inline-flex h-7 cursor-pointer items-center rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 text-xs text-white transition hover:bg-white/[0.08]">Open</button>
        )}
        <PaneWindowButton label="chat" onPopOut={onPopOut} onDockBack={onDockBack} />
        <button type="button" onClick={onClose} aria-label="Close chat pane" title="Close this pane" className="grid size-8 cursor-pointer place-items-center rounded-lg text-subtle transition hover:bg-white/[0.08] hover:text-white"><X size={17} /></button>
      </div>
      {writing ? (
        <LiveChat live={live} />
      ) : (
      <ol aria-label="Messages" className="m-0 flex min-h-0 flex-1 list-none flex-col gap-2 overflow-y-auto p-3">
        {snapshot?.messages.map((message, index) => (
          <li key={index} data-role={message.role} className={message.role === 'user' ? 'ml-6 self-end rounded-xl bg-white/[0.06] px-3 py-2' : 'mr-6 px-1'}>
            <p className="m-0 whitespace-pre-wrap break-words text-xs leading-relaxed text-white">{message.text}</p>
          </li>
        ))}
      </ol>
      )}
    </section>
  );
}
