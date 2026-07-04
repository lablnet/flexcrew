import { Send, X } from 'lucide-react';
import type { VoiceTranscriptEntry } from '@flexcrew/core/services/voice/index.js';
import { cn } from '@lablnet/ui';
import type { CallTypedMessage } from '../../hooks/useCallTypedMessage.js';
import { speakerLabel } from '../../lib/voice/callView.js';

export interface CallTranscriptDrawerProps {
  entries: readonly VoiceTranscriptEntry[];
  draft: CallTypedMessage;
  onClose: () => void;
}

const ROW_TONE: Record<VoiceTranscriptEntry['role'], string> = {
  user: 'ml-6 bg-brand/20 text-white',
  tool: 'border border-white/[0.08] bg-white/[0.03] text-subtle italic',
  assistant: 'mr-4 bg-surface-elevated text-white',
};

/** Right-hand live transcript with the type-while-on-call form. */
export function CallTranscriptDrawer({ entries, draft, onClose }: CallTranscriptDrawerProps) {
  return (
    // Fixed width (capped on narrow windows) so long messages wrap instead of widening the panel.
    <aside className="flex w-[22rem] max-w-[45%] min-w-0 shrink-0 flex-col border-l border-white/[0.08] bg-surface-sidebar">
      <div className="flex items-center justify-between border-b border-white/[0.06] px-4 pt-10 pb-3">
        <h3 className="m-0 text-sm font-semibold text-white">Live Transcript</h3>
        <button
          type="button"
          onClick={onClose}
          className="grid h-7 w-7 place-items-center rounded-lg border-0 bg-transparent text-subtle hover:bg-white/[0.06] hover:text-white cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
        {entries.length === 0 ? (
          <p className="text-xs text-subtle">Speak or type below — transcripts save automatically to this chat.</p>
        ) : (
          entries.map((item) => (
            <div
              key={item.id}
              className={cn(
                'min-w-0 whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-xs leading-relaxed',
                ROW_TONE[item.role]
              )}
            >
              <div className="mb-0.5 text-[10px] font-semibold uppercase tracking-wide text-subtle">
                {speakerLabel(item.role)}
              </div>
              {item.text}
            </div>
          ))
        )}
      </div>
      <form
        className="flex items-center gap-2 border-t border-white/[0.06] p-3"
        onSubmit={(e) => {
          e.preventDefault();
          draft.submit();
        }}
      >
        <input
          value={draft.draft}
          onChange={(e) => draft.setDraft(e.target.value)}
          placeholder="Type a message during call…"
          className="min-w-0 flex-1 rounded-xl border border-white/10 bg-surface-input px-3 py-2 text-xs text-white outline-none placeholder:text-subtle/60 focus:border-brand/50"
        />
        <button
          type="submit"
          disabled={!draft.canSend}
          className="grid h-8 w-8 shrink-0 place-items-center rounded-xl border-0 bg-brand text-brand-on disabled:opacity-40 cursor-pointer"
          title="Send during call"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </aside>
  );
}
