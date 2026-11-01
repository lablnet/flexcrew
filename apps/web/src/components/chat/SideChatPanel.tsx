import { useState, type FormEvent } from 'react';
import { ArrowRight, ArrowUp, Loader2, MessageSquareDashed, X } from 'lucide-react';
import { InlineError, MarkdownContent } from '@flexcrew/ui';
import { useApi } from '../../hooks/useApi.js';
import { errorMessage } from '../../hooks/useAsync.js';

interface SideTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

/**
 * Parallel Side Chat drawer beside the main chat (non-persisted, uses `/api/quick/chat`),
 * with 1-click "Send to main chat" handoff just like Desktop.
 */
export function SideChatPanel({
  model,
  onSendToMain,
  onClose,
}: {
  model: string | null;
  onSendToMain: (text: string) => void;
  onClose: () => void;
}) {
  const api = useApi();
  const [turns, setTurns] = useState<SideTurn[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const prompt = draft.trim();
    if (!prompt || !model || busy) return;
    setDraft('');
    setError(null);
    setTurns((prev) => [...prev, { id: crypto.randomUUID(), role: 'user', text: prompt }]);
    setBusy(true);
    try {
      const { text } = await api.quickChat({ model, message: prompt });
      setTurns((prev) => [...prev, { id: crypto.randomUUID(), role: 'assistant', text }]);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside aria-label="Side chat" className="hidden h-full w-96 shrink-0 flex-col border-l border-white/[0.06] bg-surface-sidebar lg:flex">
      <div className="flex items-center justify-between border-b border-white/[0.06] px-3 py-2.5">
        <span className="flex items-center gap-2 text-xs font-semibold text-white">
          <MessageSquareDashed className="h-4 w-4 text-brand-lighter" /> Side Chat
          <span className="rounded bg-white/10 px-1.5 py-0.5 text-3xs font-normal text-subtle">Ephemeral</span>
        </span>
        <button type="button" onClick={onClose} aria-label="Close side chat"
          className="cursor-pointer rounded-md border-0 bg-transparent p-1 text-subtle hover:bg-white/10 hover:text-white">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        {turns.length === 0 && (
          <p className="text-xs text-subtle-dim">
            Ask a quick side question without cluttering your main thread. Hand off any reply to the main chat in one click.
          </p>
        )}
        {turns.map((turn) => (
          <div key={turn.id} className={`rounded-xl p-3 text-xs ${turn.role === 'user' ? 'ml-6 bg-brand/15 text-white' : 'bg-white/[0.04] text-subtle-light'}`}>
            {turn.role === 'assistant' ? <MarkdownContent content={turn.text} /> : turn.text}
            {turn.role === 'assistant' && (
              <div className="mt-2 flex justify-end">
                <button
                  type="button"
                  onClick={() => onSendToMain(turn.text)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2 py-1 text-2xs text-white hover:bg-white/10"
                >
                  Use in main chat <ArrowRight className="h-3 w-3" />
                </button>
              </div>
            )}
          </div>
        ))}
        {busy && (
          <div className="flex items-center gap-2 text-xs text-subtle">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Thinking…
          </div>
        )}
        {error && <InlineError message={error} />}
      </div>

      <form onSubmit={(e) => void submit(e)} className="flex items-center gap-2 border-t border-white/[0.06] p-3">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          disabled={!model || busy}
          placeholder={model ? 'Ask a side question…' : 'Select a model first'}
          className="min-w-0 flex-1 rounded-xl border border-white/10 bg-surface-input px-3 py-2 text-xs text-white outline-none focus:border-brand disabled:opacity-40"
        />
        <button type="submit" disabled={!draft.trim() || !model || busy} aria-label="Send side message"
          className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-brand text-brand-on disabled:opacity-40">
          <ArrowUp className="h-4 w-4" />
        </button>
      </form>
    </aside>
  );
}
