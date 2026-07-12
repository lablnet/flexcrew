import { MessagesSquare } from 'lucide-react';
import type { SessionNote } from '@flexcrew/core/services/sessions/sessionDirectory.js';
import { useSessionNotes } from '../../hooks/useSessionNotes.js';

const button = 'cursor-pointer rounded-lg border border-white/10 bg-white/[0.06] px-2.5 py-1 text-xs font-medium text-white transition hover:bg-white/[0.12]';

/**
 * Messages that assistants in other chats left for this chat. They are shown to the user, who
 * decides: pass one to this chat's assistant, or dismiss it. A note cannot answer an approval.
 */
export function SessionNotesBanner({ notes }: { notes: readonly SessionNote[] }) {
  const actions = useSessionNotes();
  const note = notes[0];
  if (!note) return null;
  return (
    <aside aria-label="Message from another chat" className="fixed bottom-28 right-6 z-30 w-[min(92vw,380px)] rounded-xl border border-white/10 bg-surface-menu p-3 shadow-xl">
      <header className="flex items-center gap-2">
        <MessagesSquare className="h-4 w-4 shrink-0 text-indigo-300" />
        <p className="m-0 min-w-0 flex-1 truncate text-xs font-medium text-white" title={note.fromTitle}>From the chat “{note.fromTitle}”</p>
        {notes.length > 1 && <span className="text-2xs text-subtle">1 of {notes.length}</span>}
      </header>
      <p className="m-0 mt-1 text-2xs text-subtle">Written by the assistant in that chat, not by you.</p>
      <p className="m-0 mt-2 max-h-40 overflow-y-auto whitespace-pre-wrap text-xs leading-relaxed text-white">{note.text}</p>
      {actions.error && <p className="m-0 mt-2 text-2xs text-amber-300">{actions.error}</p>}
      <div className="mt-3 flex flex-wrap gap-1.5">
        <button type="button" onClick={() => actions.pass(note)} title="Send this message to this chat's assistant" className={button}>Send to assistant</button>
        <button type="button" onClick={() => actions.dismiss(note)} className={button}>Dismiss</button>
        <button type="button" onClick={actions.block} title="Other chats can no longer leave messages here" className={button}>Turn off for this chat</button>
      </div>
    </aside>
  );
}
