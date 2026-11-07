import { useState } from 'react';
import { GitFork } from 'lucide-react';
import { timelineTurns, turnEndId } from '../../lib/timeline.js';
import type { ChatMessage } from '../../lib/types.js';

/** Lists the turns of the chat; "Fork" starts a new chat from that turn's reply and leaves this one as it is. */
export function TimelineMenu({ messages, onFork }: { messages: readonly ChatMessage[]; onFork: (messageId: string) => void }) {
  const [open, setOpen] = useState(false);
  const turns = timelineTurns(messages);
  if (turns.length < 2) return null;
  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-label="Timeline" title="Fork the conversation from an earlier turn"
        className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2 py-1 text-xs text-subtle-light hover:bg-white/[0.08] hover:text-white">
        <GitFork className="h-3.5 w-3.5" /><span className="hidden sm:inline">Timeline</span>
      </button>
      {open && (
        <ul className="absolute right-0 top-full z-20 mt-2 max-h-80 w-80 list-none space-y-1 overflow-y-auto rounded-xl border border-white/10 bg-surface-panel p-2 shadow-xl">
          {turns.map((t) => (
            <li key={t.id} className="flex items-center justify-between gap-2 text-xs text-subtle-light">
              <span className="min-w-0 truncate" title={t.preview}>{t.position}. {t.preview}</span>
              <button type="button" onClick={() => { setOpen(false); onFork(turnEndId(messages, t.id)); }}
                className="shrink-0 cursor-pointer rounded-md border border-white/10 bg-transparent px-2 py-0.5 text-2xs text-white hover:bg-white/10">Fork</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
