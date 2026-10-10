import { useRef } from 'react';
import { ArrowUp, Paperclip, Square, X } from 'lucide-react';
import { ChatTranscript } from '@flexcrew/ui';
import type { LiveChatController } from '../../hooks/useLiveChat.js';

/**
 * One chat with its own composer: transcript, an inline approval card, a note when it asks a
 * question, and a plain message box. Markup only; `useLiveChat` holds the behaviour. Used by the
 * pane beside the open chat and by a chat's own window.
 */
export function LiveChat({ live }: { live: LiveChatController }) {
  const { chat } = live;
  const picker = useRef<HTMLInputElement>(null);
  return (
    <>
      <div aria-label="Messages" role="log" className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <ChatTranscript model={chat.state?.model} messages={live.messages} streamText={chat.streamText} processing={chat.processing}
          status={chat.status} error={chat.error} compact timerKey={live.timerKey} />
      </div>
      {chat.approval && (
        <div role="alert" aria-label="Approval needed" className="shrink-0 border-t border-white/[0.08] bg-amber-500/10 px-3 py-2">
          <p className="m-0 text-xs font-medium text-amber-200">This chat needs your approval ({chat.approval.type})</p>
          <p className="m-0 mt-1 max-h-24 overflow-y-auto whitespace-pre-wrap break-words font-mono text-[11px] text-white">{chat.approval.details}</p>
          <div className="mt-2 flex gap-1.5">
            <button type="button" onClick={() => live.answer(chat.approval!, 'once')} className="cursor-pointer rounded-lg border border-brand/40 bg-brand/20 px-2.5 py-1 text-xs text-white hover:bg-brand/30">Allow once</button>
            <button type="button" onClick={() => live.answer(chat.approval!, 'deny')} className="cursor-pointer rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-xs text-white hover:bg-white/[0.08]">Deny</button>
          </div>
        </div>
      )}
      {chat.qa && (
        <p role="alert" className="m-0 shrink-0 border-t border-white/[0.08] bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          This chat is asking you a question. Open it in the app to answer.
        </p>
      )}
      {live.queue.length > 0 && (
        <div aria-label="Waiting messages" className="shrink-0 border-t border-white/[0.08] px-3 py-1.5">
          <p className="m-0 mb-1 flex items-center gap-2 text-[11px] text-subtle">
            {live.held ? 'Waiting messages are held.' : 'Sent when this chat is idle:'}
            {live.held && <button type="button" onClick={live.resume} className="cursor-pointer border-0 bg-transparent p-0 text-[11px] text-indigo-300 hover:underline">Resume</button>}
          </p>
          <ul className="m-0 max-h-20 list-none space-y-0.5 overflow-y-auto p-0">
            {live.queue.map(message => (
              <li key={message.id} className="flex items-center gap-2 text-xs text-white">
                <span className="min-w-0 flex-1 truncate">{message.text || `${message.attachments.length} file(s)`}</span>
                {message.steering && <span className="shrink-0 whitespace-nowrap text-[11px] text-indigo-300" title="The agent takes this at its next step. If the reply ends first, it is sent as usual.">Joining this turn</span>}
                {live.canSteer(message) && (
                  <button type="button" onClick={() => live.steerQueued(message.id)} title="The agent reads it at its next step; the reply is not stopped." className="shrink-0 cursor-pointer whitespace-nowrap border-0 bg-transparent p-0 text-[11px] text-indigo-300 hover:underline">Add to this turn</button>
                )}
                <button type="button" onClick={() => live.removeQueued(message.id)} aria-label="Remove waiting message" className="cursor-pointer border-0 bg-transparent p-0 text-[11px] text-subtle hover:text-white">Remove</button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {(live.attachments.length > 0 || live.attachError) && (
        <div aria-label="Attached files" className="flex shrink-0 flex-wrap items-center gap-1.5 border-t border-white/[0.08] px-3 py-1.5">
          {live.attachments.map(file => (
            <span key={file.id} className="inline-flex max-w-[12rem] items-center gap-1 rounded-md bg-white/[0.06] px-2 py-0.5 text-[11px] text-white">
              <span className="truncate">{file.name}</span>
              <button type="button" onClick={() => live.removeAttachment(file.id)} aria-label={`Remove ${file.name}`} className="cursor-pointer border-0 bg-transparent p-0 text-subtle hover:text-white"><X size={11} /></button>
            </span>
          ))}
          {live.attachError && <span role="alert" className="text-[11px] text-amber-300">{live.attachError}</span>}
        </div>
      )}
      <form onSubmit={event => { event.preventDefault(); void live.send(); }} className="flex shrink-0 items-end gap-2 border-t border-white/[0.08] p-2.5">
        <textarea aria-label="Message to this chat" value={live.text} onChange={event => live.setText(event.target.value)} rows={2} disabled={!chat.state}
          onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void live.send(); } }}
          placeholder="Message this chat" className="min-h-0 flex-1 resize-none rounded-lg border border-white/10 bg-surface-input px-2.5 py-2 text-xs text-white outline-none focus:border-brand/50" />
        {live.canAttach && (
          <>
            <input ref={picker} type="file" multiple hidden aria-label="Choose files to attach" onChange={event => { void live.attach(Array.from(event.target.files ?? [])); event.target.value = ''; }} />
            <button type="button" onClick={() => picker.current?.click()} disabled={!chat.state} aria-label="Attach files" title="Attach files" className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg bg-white/[0.06] text-subtle hover:bg-white/[0.12] hover:text-white disabled:cursor-default disabled:opacity-40"><Paperclip size={14} /></button>
          </>
        )}
        {chat.processing && (
          <button type="button" onClick={live.stop} aria-label="Stop this chat" title="Stop" className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg bg-white/[0.08] text-white hover:bg-white/[0.14]"><Square size={13} className="fill-current" /></button>
        )}
        <button type="submit" disabled={!live.canSend} aria-label="Send to this chat" title={chat.processing ? 'Send when this chat is idle' : 'Send'} className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg bg-brand/30 text-white hover:bg-brand/40 disabled:cursor-default disabled:opacity-40"><ArrowUp size={15} /></button>
      </form>
    </>
  );
}
