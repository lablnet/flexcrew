import { useState } from 'react';
import { Button } from '@lablnet/ui';
import { Settings2, Save } from 'lucide-react';
import { enabledModelChoices } from '@flexcrew/core/services/settings/chatModel.js';
import { preferenceGroups, type DesktopPreferences } from '@flexcrew/core/services/settings/preferences.js';
import type { SettingsSnapshot } from '@flexcrew/core/services/settings/types.js';
import { SettingsSwitch } from './ModelList.js';
import { settingsInputClass } from './ProviderSettings.js';
import { ShortcutField } from './ShortcutField.js';

interface Field { key: keyof DesktopPreferences; label: string; description?: string; kind: string; choices?: string[]; min?: number; max?: number; step?: number }

/** Text settings that name a model: they offer the enabled models as suggestions. */
const MODEL_FIELDS: ReadonlySet<string> = new Set(['safetyCheckModel', 'suggestionModel', 'exploreModel']);

export function PreferenceSettings({ section, snapshot, disabled, onSaved, onDirty }: {
  section: string; snapshot: SettingsSnapshot; disabled?: boolean; onSaved: (snapshot: SettingsSnapshot) => void; onDirty: (dirty: boolean) => void;
}) {
  const [draft, setDraft] = useState(snapshot.preferences);
  const [password, setPassword] = useState('');
  const [removePassword, setRemovePassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [changed, setChanged] = useState(false);
  const group = preferenceGroups.find(g => g.id === section)!;
  const update = (key: string, value: unknown) => { setDraft(previous => ({ ...previous, [key]: value })); onDirty(true); setChanged(true); setSaved(false); };
  const save = async () => {
    setBusy(true); setError('');
    try {
      const result = await window.agentApi.savePreferences({ ...draft, proxyPassword: password || undefined, removeProxyPassword: removePassword, revision: snapshot.revision });
      setDraft(result.preferences); onSaved(result); onDirty(false); setChanged(false); setSaved(true); setPassword(''); setRemovePassword(false);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save settings.'); }
    finally { setBusy(false); }
  };
  return <div className="space-y-6">
    {/* Models Settings already offers, as suggestions for a provider:model field (anything valid may still be typed). */}
    <datalist id="setting-model-choices">{enabledModelChoices(snapshot).map(choice => <option key={choice.id} value={choice.id}>{choice.label}</option>)}</datalist>
    <div className="flex gap-4 items-start"><div className="rounded-2xl bg-indigo-500/10 p-3 ring-1 ring-indigo-500/20"><Settings2 className="h-6 w-6 text-indigo-300" /></div><div><h2 className="text-xl font-semibold text-white">{group.title}</h2><p className="mt-2 text-sm text-muted-foreground">{group.description}</p></div></div>
    <fieldset disabled={busy || disabled} className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.02] divide-y divide-white/[0.06]">
      {(group.fields as Field[]).map(field => {
        const value = draft[field.key as keyof typeof draft];
        return <div key={field.key} className={`p-5 ${field.kind === 'switch' ? 'flex items-center justify-between gap-5' : 'space-y-3'}`}>
          <div><label htmlFor={`setting-${field.key}`} className="text-sm font-medium text-white">{field.label}</label>{field.description && <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{field.description}</p>}</div>
          {field.kind === 'switch' ? <SettingsSwitch checked={!!value} disabled={busy || disabled} label={field.label} onChange={checked => update(field.key, checked)} />
            : field.kind === 'select' ? <select id={`setting-${field.key}`} className={settingsInputClass} value={String(value ?? 'automatic')} onChange={e => update(field.key, e.target.value === 'automatic' ? null : e.target.value)}>{field.choices?.map(choice => <option key={choice} value={choice}>{choice === 'build' ? 'Code' : choice.charAt(0).toUpperCase() + choice.slice(1)}</option>)}</select>
            : field.kind === 'shortcut' ? <ShortcutField id={`setting-${field.key}`} value={String(value ?? '')} onChange={next => update(field.key, next)} clearable disabled={busy || disabled} />
            : field.kind === 'textarea' || field.kind === 'lines' ? <textarea id={`setting-${field.key}`} rows={field.kind === 'textarea' ? 5 : 3} className={settingsInputClass} value={Array.isArray(value) ? value.join('\n') : String(value ?? '')} onChange={e => update(field.key, field.kind === 'lines' ? e.target.value.split('\n') : e.target.value)} />
            : <input id={`setting-${field.key}`} list={MODEL_FIELDS.has(field.key) ? 'setting-model-choices' : undefined} type={field.kind === 'number' ? 'number' : 'text'} className={settingsInputClass} value={String(value ?? '')} min={field.min} max={field.max} step={field.step ?? 1} placeholder={field.kind === 'number' ? 'Automatic / no override' : 'Not configured'} onChange={e => update(field.key, field.kind === 'number' ? e.target.value === '' ? null : Number(e.target.value) : e.target.value)} />}
        </div>;
      })}
      {section === 'network' && <div className="p-5 space-y-3"><label className="block space-y-2 text-sm text-white">Proxy password {snapshot.hasProxyPassword && <span className="text-emerald-300">· Saved securely</span>}<input type="password" autoComplete="off" className={settingsInputClass} value={password} placeholder="Enter a replacement password" onChange={e => { setPassword(e.target.value); onDirty(true); }} /></label><label className="flex gap-2 text-xs text-muted-foreground"><input type="checkbox" checked={removePassword} onChange={e => { setRemovePassword(e.target.checked); onDirty(true); }} />Remove saved proxy password</label></div>}
    </fieldset>
    <div className="flex items-center justify-end gap-4">
      {(changed || password || removePassword) && <p role="status" className="mr-auto flex items-center gap-2 text-xs text-amber-300"><span className="h-1.5 w-1.5 rounded-full bg-amber-300" />Unsaved changes</p>}
      <Button variant="primary" disabled={busy || disabled || !(changed || password || removePassword)} onClick={() => void save()}><Save className="mr-2 h-4 w-4" />{busy ? 'Saving…' : 'Save preferences'}</Button>
    </div>
    {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}{saved && <p role="status" className="text-sm text-emerald-300">Preferences saved. Workspace access changes apply to newly opened chats.</p>}
  </div>;
}
