import { useState, type FormEvent } from 'react';
import { Check, Flag, Loader2, Play } from 'lucide-react';
import { AppDialog, InlineError, MarkdownContent } from '@flexcrew/ui';
import { useApi } from '../../hooks/useApi.js';
import { errorMessage } from '../../hooks/useAsync.js';
import { PROVIDERS } from '../../lib/models.js';
import type { ProviderKeyView, RaceResultItem } from '../../lib/types.js';

/** Race Mode dialog: run one prompt across 2-3 BYOK models in parallel and promote the winning reply. */
export function RaceDialog({
  open,
  keys,
  onClose,
  onPickWinner,
}: {
  open: boolean;
  keys: ProviderKeyView[];
  onClose: () => void;
  onPickWinner: (prompt: string, winnerText: string) => void;
}) {
  const api = useApi();
  const availableModels = PROVIDERS
    .filter((p) => keys.some((k) => k.provider === p.id))
    .flatMap((p) => p.models.slice(0, 2).map((m) => `${p.id}:${m}`));

  const [selected, setSelected] = useState<string[]>(() => availableModels.slice(0, 2));
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<RaceResultItem[]>([]);

  const toggleModel = (id: string) => {
    setSelected((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 4 ? [...prev, id] : prev);
  };

  const runRace = async (e: FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || selected.length < 2) return;
    setBusy(true);
    setError(null);
    setResults([]);
    try {
      setResults(await api.quickRace({ prompt: prompt.trim(), models: selected }));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppDialog open={open} onOpenChange={(next) => { if (!next) onClose(); }} title="Race Mode — Compare Models" size="lg">
      <div className="space-y-4">
        <form onSubmit={(e) => void runRace(e)} className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {availableModels.map((id) => {
              const active = selected.includes(id);
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => toggleModel(id)}
                  className={`cursor-pointer rounded-full border px-3 py-1 font-mono text-xs transition ${
                    active ? 'border-brand bg-brand/20 text-white' : 'border-white/10 bg-white/[0.03] text-subtle hover:text-white'
                  }`}
                >
                  {id}
                </button>
              );
            })}
            {availableModels.length < 2 && (
              <p className="m-0 text-xs text-amber-300">Add at least 1 BYOK provider key with 2+ models in Settings to race.</p>
            )}
          </div>
          <div className="flex gap-2">
            <input
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Enter a prompt to race across selected models…"
              className="min-w-0 flex-1 rounded-xl border border-white/10 bg-surface-input px-3 py-2 text-sm text-white outline-none focus:border-brand"
            />
            <button
              type="submit"
              disabled={busy || selected.length < 2 || !prompt.trim()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border-0 bg-brand px-4 py-2 text-xs font-medium text-brand-on hover:bg-brand-hover disabled:opacity-40"
            >
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
              Race ({selected.length})
            </button>
          </div>
        </form>

        {error && <InlineError message={error} />}

        {results.length > 0 && (
          <div className="grid gap-3 md:grid-cols-2">
            {results.map((r) => (
              <div key={r.model} className="flex flex-col justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.02] p-4">
                <div>
                  <div className="mb-2 flex items-center justify-between gap-2 border-b border-white/[0.06] pb-2">
                    <span className="font-mono text-xs font-semibold text-white">{r.model}</span>
                    <span className="text-2xs text-subtle-dim">{(r.durationMs / 1000).toFixed(2)}s</span>
                  </div>
                  {r.error ? (
                    <InlineError message={r.error} />
                  ) : (
                    <div className="max-h-64 overflow-y-auto text-xs text-subtle-light">
                      <MarkdownContent content={r.text} />
                    </div>
                  )}
                </div>
                {!r.error && (
                  <button
                    type="button"
                    onClick={() => { onPickWinner(prompt, r.text); onClose(); }}
                    className="inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-lg border border-brand/40 bg-brand/15 px-3 py-1.5 text-xs font-medium text-white hover:bg-brand/25"
                  >
                    <Check className="h-3.5 w-3.5" /> Use this response
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {results.length === 0 && !busy && (
          <div className="flex items-center gap-2 text-xs text-subtle-dim">
            <Flag className="h-4 w-4" /> Select 2–4 models above and run a side-by-side comparison.
          </div>
        )}
      </div>
    </AppDialog>
  );
}
