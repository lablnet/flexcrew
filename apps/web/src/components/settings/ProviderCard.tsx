import { Check, Trash2 } from 'lucide-react';
import { useProviderDraft } from '../../hooks/useProviderDraft.js';
import type { ProviderInfo } from '../../lib/models.js';
import type { ProviderKeyView } from '../../lib/types.js';

const input = 'w-full rounded-lg border border-white/10 bg-surface-input px-3 py-2 text-sm text-white outline-none focus:border-brand';

interface ProviderCardProps {
  info: ProviderInfo;
  saved: ProviderKeyView | undefined;
  busy: boolean;
  onSave: (input: { apiKey?: string; baseUrl?: string }) => Promise<boolean>;
  onRemove: () => void;
}

export function ProviderCard({ info, saved, busy, onSave, onRemove }: ProviderCardProps) {
  const draft = useProviderDraft(info, saved, onSave);

  return (
    <form
      onSubmit={(event) => { event.preventDefault(); void draft.submit(); }}
      className="space-y-3 rounded-2xl border border-white/10 bg-surface-card p-4"
      aria-label={`${info.label} settings`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="m-0 text-sm font-semibold text-white">{info.label}</h2>
          <p className="m-0 mt-0.5 text-xs text-subtle">{info.hint}</p>
        </div>
        {saved && (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-2xs text-emerald-400">
            <Check className="h-3 w-3" /> {saved.hasKey ? `Key ••••${saved.last4}` : 'Configured'}
          </span>
        )}
      </div>

      {(info.needsKey || !info.needsBaseUrl || info.id === 'compatible') && (
        <label className="block text-xs text-subtle">
          API key{info.needsKey ? '' : ' (optional)'}
          <input className={input} type="password" autoComplete="off" value={draft.apiKey} onChange={(event) => draft.setApiKey(event.target.value)}
            placeholder={saved?.hasKey ? 'Saved — enter a new key to replace it' : 'Paste your key'} />
        </label>
      )}
      {info.needsBaseUrl && (
        <label className="block text-xs text-subtle">
          Base URL
          <input className={input} type="url" value={draft.baseUrl} onChange={(event) => draft.setBaseUrl(event.target.value)} placeholder="https://…" />
        </label>
      )}

      <div className="flex items-center gap-2">
        <button type="submit" disabled={!draft.ready || busy} className="cursor-pointer rounded-lg border-0 bg-brand px-3 py-1.5 text-sm font-medium text-brand-on transition hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50">
          {busy ? 'Saving…' : 'Save'}
        </button>
        {saved && (
          <button type="button" onClick={onRemove} disabled={busy} className="inline-flex cursor-pointer items-center gap-1 rounded-lg border-0 bg-transparent px-2 py-1.5 text-xs text-red-400 hover:bg-red-500/10">
            <Trash2 className="h-3.5 w-3.5" /> Remove
          </button>
        )}
      </div>
    </form>
  );
}
