import { MessagesSquare, X } from 'lucide-react';
import { ChatTranscript } from '@flexcrew/ui';
import { ArrowUp, Square } from 'lucide-react';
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
}

/** Another chat of the same kind beside the open one. Read only: replying means opening it. */
export function ChatViewPane({ view, live, onOpenChat, onClose }: ChatViewPaneProps) {
  const { snapshot } = view;
  const writing = !!view.live;
  const liveState = live.chat.state;
  return (
    <section aria-label="Chat beside" data-docked="true" className="flex h-full min-h-0 flex-col bg-surface-sidebar text-white">
      <div className="flex h-14 shrink-0 items-center gap-2.5 border-b border-white/[0.08] bg-surface-elevated px-4">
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
        <button type="button" onClick={onClose} aria-label="Close chat pane" title="Close this pane" className="grid size-8 cursor-pointer place-items-center rounded-lg text-subtle transition hover:bg-white/[0.08] hover:text-white"><X size={17} /></button>
      </div>
      {writing ? (
        <>
          <div aria-label="Messages" role="log" className="flex min-h-0 flex-1 flex-col overflow-y-auto">
            <ChatTranscript model={liveState?.model} messages={live.messages} streamText={live.chat.streamText} processing={live.chat.processing}
              status={live.chat.status} error={live.chat.error} compact />
          </div>
          {live.chat.approval && (
            <div role="alert" aria-label="Approval needed" className="shrink-0 border-t border-white/[0.08] bg-amber-500/10 px-3 py-2">
              <p className="m-0 text-xs font-medium text-amber-200">This chat needs your approval ({live.chat.approval.type})</p>
              <p className="m-0 mt-1 max-h-24 overflow-y-auto whitespace-pre-wrap break-words font-mono text-[11px] text-white">{live.chat.approval.details}</p>
              <div className="mt-2 flex gap-1.5">
                <button type="button" onClick={() => live.answer(live.chat.approval!, 'once')} className="cursor-pointer rounded-lg border border-brand/40 bg-brand/20 px-2.5 py-1 text-xs text-white hover:bg-brand/30">Allow once</button>
                <button type="button" onClick={() => live.answer(live.chat.approval!, 'deny')} className="cursor-pointer rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-xs text-white hover:bg-white/[0.08]">Deny</button>
              </div>
            </div>
          )}
          {live.chat.qa && (
            <p role="alert" className="m-0 shrink-0 border-t border-white/[0.08] bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
              This chat is asking you a question. Open it to answer.
            </p>
          )}
          <form onSubmit={event => { event.preventDefault(); void live.send(); }} className="flex shrink-0 items-end gap-2 border-t border-white/[0.08] p-2.5">
            <textarea aria-label="Message to this chat" value={live.text} onChange={event => live.setText(event.target.value)} rows={2} disabled={!liveState}
              onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void live.send(); } }}
              placeholder="Message this chat" className="min-h-0 flex-1 resize-none rounded-lg border border-white/10 bg-surface-input px-2.5 py-2 text-xs text-white outline-none focus:border-brand/50" />
            {live.chat.processing ? (
              <button type="button" onClick={live.stop} aria-label="Stop this chat" title="Stop" className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg bg-white/[0.08] text-white hover:bg-white/[0.14]"><Square size={13} className="fill-current" /></button>
            ) : (
              <button type="submit" disabled={!live.canSend} aria-label="Send to this chat" title="Send" className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg bg-brand/30 text-white hover:bg-brand/40 disabled:cursor-default disabled:opacity-40"><ArrowUp size={15} /></button>
            )}
          </form>
        </>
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
