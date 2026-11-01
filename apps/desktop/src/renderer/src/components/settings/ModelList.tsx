import { Check, Search, Star } from 'lucide-react';
import { useState } from 'react';
import type { ModelOption } from '@flexcrew/core/services/settings/types.js';

/**
 * On/off switch for settings. The track is 44 x 24 with a 1px border, so the knob (18px) sits in a
 * 42 x 22 box: 2px from every edge when off, and moved by exactly 20px when on, so it is centred
 * at both ends.
 */
export function SettingsSwitch({ checked, disabled, label, title, onChange }: { checked: boolean; disabled?: boolean; label: string; title?: string; onChange: (checked: boolean) => void }) {
  return <button type="button" role="switch" aria-label={label} title={title} aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)}
    className={`relative h-6 w-11 shrink-0 cursor-pointer rounded-full border transition-colors focus-visible:ring-2 focus-visible:ring-indigo-400 disabled:cursor-default disabled:opacity-40 ${checked ? 'bg-indigo-500 border-indigo-400' : 'bg-white/10 border-white/10'}`}>
    <span aria-hidden="true" className={`absolute left-0.5 top-0.5 h-[18px] w-[18px] rounded-full bg-solid shadow transition-transform ${checked ? 'translate-x-5' : 'translate-x-0'}`} />
  </button>;
}

export function ModelList({ models, enabled, defaultModel, disabled, onEnabled, onDefault, discoveredIds }: {
  models: ModelOption[]; enabled: string[]; defaultModel: string; disabled?: boolean;
  onEnabled: (models: string[]) => void; onDefault: (id: string) => void;
  discoveredIds?: string[];
}) {
  const [search, setSearch] = useState('');
  const shown = models.filter(m => `${m.id} ${m.name}`.toLowerCase().includes(search.toLowerCase()));
  return <section className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.02]">
    <div className="border-b border-white/10 p-4 space-y-3">
      <div className="flex items-center justify-between gap-3"><div><h3 className="text-sm font-semibold text-white">Model library</h3><p className="mt-1 text-xs text-muted-foreground">{enabled.length} enabled · {models.length} available. Enabled models appear in your chat picker.</p></div><span className="rounded-lg bg-indigo-500/15 p-2 text-indigo-300"><Check className="h-4 w-4" /></span></div>
      <div className="relative"><Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" /><input aria-label="Search models" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search models by name or ID…" className="w-full rounded-lg border border-white/10 bg-surface-sidebar pl-9 pr-3 py-2 text-sm text-white outline-none focus:ring-2 focus:ring-indigo-500" /></div>
      <div className="flex gap-4 text-xs"><button type="button" disabled={disabled} className="text-indigo-300 hover:text-white" onClick={() => onEnabled([...new Set([...enabled, ...shown.map(m => m.id)])])}>Enable {search ? 'matching' : 'all'}</button><button type="button" disabled={disabled} className="text-muted-foreground hover:text-white" onClick={() => onEnabled(enabled.filter(id => !shown.some(m => m.id === id)))}>Disable {search ? 'matching' : 'all'}</button></div>
    </div>
    <div className="max-h-80 overflow-y-auto divide-y divide-white/[0.06]">
      {!shown.length && <p className="p-6 text-center text-sm text-muted-foreground">{models.length ? 'No models match your search.' : 'Fetch models above or add a model ID below.'}</p>}
      {shown.map(m => { const active = enabled.includes(m.id); return <div key={m.id} className={`flex items-center gap-3 p-4 ${active ? 'bg-indigo-500/[0.03]' : ''}`}>
        <div className="min-w-0 flex-1"><div className="flex items-center gap-2"><p className={`truncate text-sm font-medium ${active ? 'text-white' : 'text-muted-foreground'}`}>{m.name}</p>{active && defaultModel === m.id && <span className="shrink-0 rounded-md bg-indigo-500/15 px-2 py-0.5 text-[10px] text-indigo-300">Default</span>}</div><p className="mt-0.5 truncate text-xs text-muted-foreground">{m.id}</p>{discoveredIds && !discoveredIds.includes(m.id) && <p className="mt-1 text-[10px] text-amber-300">Not in the discovered list · model ID not verified</p>}</div>
        <button type="button" disabled={disabled || !active} title="Set default model" aria-label={`Set ${m.id} as default`} onClick={() => onDefault(m.id)} className={`rounded-lg p-2 disabled:opacity-20 ${defaultModel === m.id ? 'text-amber-300' : 'text-muted-foreground hover:bg-white/5'}`}><Star className={`h-4 w-4 ${defaultModel === m.id ? 'fill-current' : ''}`} /></button>
        <SettingsSwitch label={`Enable ${m.id}`} checked={active} disabled={disabled} onChange={checked => onEnabled(checked ? [...enabled, m.id] : enabled.filter(id => id !== m.id))} />
      </div>; })}
    </div>
  </section>;
}
