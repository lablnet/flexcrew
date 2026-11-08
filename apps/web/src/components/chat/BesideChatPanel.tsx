import { useState } from 'react';
import { Columns2, X } from 'lucide-react';
import { ChatTranscript, EmptyState, InlineError } from '@flexcrew/ui';
import { useBesideChat } from '../../hooks/useBesideChat.js';
import type { Chat } from '../../lib/types.js';

/** Another chat shown next to the open one: read it, and send it a message while you work on something else. */
export function BesideChatPanel({ chats, currentId, onClose }: { chats: readonly Chat[]; currentId: string | undefined; onClose: () => void }) {
  const [chatId, setChatId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const beside = useBesideChat(chatId, chats.find((c) => c.id === chatId)?.lastMessageAt);
  const options = chats.filter((c) => c.id !== currentId && !c.archived);

  return (
    <aside aria-label="Chat beside" className="hidden h-full w-96 shrink-0 flex-col border-l border-white/[0.06] bg-surface-sidebar lg:flex">
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] px-3 py-2.5">
        <span className="flex items-center gap-2 text-xs font-semibold text-white"><Columns2 className="h-3.5 w-3.5" /> Chat beside</span>
        <button type="button" aria-label="Close chat beside" onClick={onClose} className="cursor-pointer border-0 bg-transparent p-1 text-subtle hover:text-white"><X className="h-4 w-4" /></button>
      </div>
      <div className="border-b border-white/[0.06] p-2">
        <select aria-label="Chat to show" value={chatId ?? ''} onChange={(e) => setChatId(e.target.value || null)}
          className="w-full rounded-lg border border-white/10 bg-surface-input px-2 py-1.5 text-xs text-white outline-none">
          <option value="">Choose a chat…</option>
          {options.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
        </select>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {beside.error && <InlineError message={beside.error} />}
        {!chatId ? <EmptyState compact title="Pick a chat" hint="It opens here and you can message it." /> : (
          <ChatTranscript messages={beside.messages} streamText="" processing={false} status="" error={null} timerKey={`beside-${chatId}`} compact />
        )}
      </div>
      {chatId && (
        <form className="flex gap-2 border-t border-white/[0.06] p-2" onSubmit={(e) => { e.preventDefault(); const text = draft.trim(); if (text && !beside.working) void beside.send(text).then((ok) => { if (ok) setDraft(''); }); }}>
          <input aria-label="Message to that chat" value={draft} onChange={(e) => setDraft(e.target.value)} disabled={beside.working || !beside.canSend}
            placeholder={beside.working ? 'It is replying…' : 'Message this chat…'}
            className="min-w-0 flex-1 rounded-lg border border-white/10 bg-surface-input px-2.5 py-1.5 text-xs text-white outline-none focus:border-brand disabled:opacity-60" />
          <button type="submit" disabled={!draft.trim() || beside.working || !beside.canSend} className="shrink-0 cursor-pointer rounded-md border-0 bg-brand px-2.5 py-1 text-xs font-medium text-brand-on disabled:opacity-40">Send</button>
        </form>
      )}
    </aside>
  );
}
