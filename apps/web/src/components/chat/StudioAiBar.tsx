import { useState, type FormEvent } from 'react';
import { ArrowUp, Loader2, Sparkles, X } from 'lucide-react';
import { InlineError, MarkdownContent } from '@flexcrew/ui';
import { useApi } from '../../hooks/useApi.js';
import { errorMessage } from '../../hooks/useAsync.js';
import { useProviderKeys } from '../../hooks/useProviderKeys.js';
import { PROVIDERS } from '../../lib/models.js';

/** Reusable BYOK AI assistant bar for Diagram, Design, Finance, and DataHub studios. */
export function StudioAiBar({
  placeholder,
  systemPrompt,
  context,
  onReply,
  mode,
  onChanged,
}: {
  placeholder: string;
  systemPrompt: string;
  context: string;
  /** Optional hook to apply AI output directly (e.g. update Mermaid source). */
  onReply?: (text: string) => void;
  /** When set, the assistant runs as an agent with this studio's tools and edits your documents directly. */
  mode?: 'design' | 'diagram' | 'datahub' | 'finance';
  /** Called after the agent finished so the page can reload what it changed. */
  onChanged?: () => void | Promise<void>;
}) {
  const api = useApi();
  const keys = useProviderKeys();
  const [prompt, setPrompt] = useState('');
  const [reply, setReply] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const firstKey = keys.keys[0];
  const defaultModel = firstKey
    ? (() => {
        const info = PROVIDERS.find((p) => p.id === firstKey.provider);
        return info?.models[0] ? `${firstKey.provider}:${info.models[0]}` : null;
      })()
    : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || !defaultModel || busy) return;
    setBusy(true);
    setError(null);
    try {
      const message = `${context}\n\nUser request: ${prompt.trim()}`;
      const { text } = mode
        ? await api.studioAgent({ mode, model: defaultModel, message })
        : await api.quickChat({ model: defaultModel, system: systemPrompt, message });
      if (mode) await onChanged?.();
      setReply(text);
      onReply?.(text);
      setPrompt('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="border-t border-white/[0.06] bg-surface-sidebar px-4 py-3 space-y-2">
      {error && <InlineError message={error} />}
      {reply && !onReply && (
        <div className="relative max-h-48 overflow-y-auto rounded-xl border border-brand/30 bg-brand/[0.06] p-3 text-xs text-subtle-light">
          <button type="button" onClick={() => setReply(null)} aria-label="Dismiss AI answer"
            className="absolute right-2 top-2 cursor-pointer border-0 bg-transparent p-1 text-subtle hover:text-white">
            <X className="h-3.5 w-3.5" />
          </button>
          <MarkdownContent content={reply} />
        </div>
      )}
      <form onSubmit={(e) => void submit(e)} className="flex items-center gap-2">
        <Sparkles className="h-4 w-4 shrink-0 text-brand-lighter" />
        <input
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          disabled={!defaultModel || busy}
          placeholder={defaultModel ? placeholder : 'Add a BYOK API key in Settings to use Studio AI'}
          className="min-w-0 flex-1 rounded-xl border border-white/10 bg-surface-input px-3 py-1.5 text-xs text-white outline-none focus:border-brand disabled:opacity-40"
        />
        <button type="submit" disabled={!prompt.trim() || !defaultModel || busy} aria-label="Ask Studio AI"
          className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-brand text-brand-on disabled:opacity-40">
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ArrowUp className="h-3.5 w-3.5" />}
        </button>
      </form>
    </div>
  );
}
