import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { fetchSettingsSnapshot, openOllamaDownloadGuide } from '../../hooks/useSettingsSnapshot.js';
import { Button } from '@lablnet/ui';
import { providerCatalog, type ProviderId, type SettingsSnapshot } from '@flexcrew/core/services/settings/types.js';
import { ModelList } from './ModelList.js';
import { Cpu, KeyRound, ShieldCheck, Server, RefreshCw } from 'lucide-react';
import { useProviderDraft } from '../../hooks/useProviderDraft.js';
import { LockedKeysNotice } from './LockedKeysNotice.js';

export const settingsInputClass = 'w-full rounded-lg border border-white/10 bg-surface-sidebar px-3 py-2 text-sm text-white outline-none focus:ring-2 focus:ring-indigo-500';

interface Props {
  snapshot: SettingsSnapshot;
  onSaved: (snapshot: SettingsSnapshot) => void;
  onDirty: (dirty: boolean) => void;
  onboarding?: boolean;
  disabled?: boolean;
}

type SaveProvider = () => Promise<boolean>;
export interface ProviderSettingsHandle { saveAll(): Promise<boolean> }

function ProviderForm({ snapshot, onSaved, onDirty, onboarding, disabled, provider, registerSave, active }: Props & { provider: ProviderId; active: boolean; registerSave: (id: ProviderId, save: SaveProvider | null) => void }) {
  const { current, endpoint, model, apiKey, removeKey, sessionOnly, makeDefault, discovery, ollama,
    busy, message, error, enabled, modelOptions, workspaceId, manualModel, canAddModel, addModel,
    editEndpoint, editKey, editEnabled, setModel, setRemoveKey, setSessionOnly, setMakeDefault,
    setWorkspaceId, setManualModel, change, loadModels, save } = useProviderDraft({ provider, snapshot, active, disabled, onSaved, onDirty });

  useEffect(() => { registerSave(provider, save); return () => registerSave(provider, null); });

  return <div className="space-y-5">
    <fieldset disabled={busy || disabled} className="space-y-4 rounded-2xl border border-white/10 bg-white/[0.02] p-5">
      <legend className="px-2 text-sm text-white">{providerCatalog.find(p => p.id === provider)!.name}</legend>
      {(provider === 'compatible' || provider === 'ollama') && <label className="block space-y-2 text-sm text-muted-foreground">Endpoint
        <input className={settingsInputClass} value={endpoint} onChange={e => editEndpoint(e.target.value)} /></label>}
      {provider !== 'ollama' && <>
        <label className="block space-y-2 text-sm text-muted-foreground">API key {current?.hasKey && <span className="text-emerald-400">· Key available</span>}
          <input type="password" autoComplete="off" spellCheck={false} className={settingsInputClass} value={apiKey} placeholder={current?.hasKey ? 'Enter a replacement key' : provider === 'compatible' ? 'Optional for local servers' : 'Enter your API key'} onChange={e => editKey(e.target.value)} /></label>
        {provider === 'google' && <p className="text-xs text-muted-foreground">Use a Gemini Developer API key from Google AI Studio. Enter only the key, without quotes or a Bearer prefix. Its API and application restrictions must permit this desktop app.</p>}
        {current?.hasKey && <details className="rounded-lg border border-white/10 p-3"><summary className="cursor-pointer text-xs text-muted-foreground">Forget this provider’s saved key</summary>
          <p className="mt-2 text-xs text-muted-foreground">Use this to disconnect a provider or remove its key from this device. It does not revoke the key at the provider. Its models need another key before they can be used.</p>
          <label className="mt-3 flex gap-2 text-xs text-rose-300"><input type="checkbox" checked={removeKey} onChange={e => { setRemoveKey(e.target.checked); change(); }} />Delete the key from FlexCrew when I save this provider</label>
        </details>}
        {!snapshot.secureStorage && <p className="text-xs text-amber-300">Secure storage is unavailable. Unlock your system keyring, or use a key for this app session only.</p>}
        <label className="flex gap-2 text-xs text-muted-foreground"><input type="checkbox" checked={sessionOnly} disabled={!snapshot.secureStorage} onChange={e => { setSessionOnly(e.target.checked); change(); }} />Use temporarily — forget when FlexCrew closes</label>
        <p className={`text-xs ${sessionOnly ? 'text-amber-300' : 'text-emerald-300'}`}>{sessionOnly ? 'Temporary: this key will be forgotten when the app closes.' : current?.hasKey && !apiKey ? 'Saved securely on this device. Available after restarting FlexCrew.' : 'Save this provider to keep the key securely on this device, including after restarting.'}</p>
      </>}
      {ollama && <div className="rounded-xl bg-indigo-500/10 p-3 text-sm text-indigo-200" role="status">
        <p className="font-medium">{ollama.state === 'running' ? 'Ollama is running' : ollama.state === 'installed' ? 'Ollama is installed' : ollama.state === 'not-found' ? 'Ollama installation not detected' : 'Ollama is unreachable'}</p>
        <p className="mt-1 text-xs">{ollama.instructions}</p><p className="mt-2 break-all text-xs text-muted-foreground">{ollama.endpoint} {ollama.diagnostic && `· ${ollama.diagnostic}`}</p>
        {ollama.state === 'not-found' && <Button variant="outline" className="mt-3" onClick={() => void openOllamaDownloadGuide()}>Installation instructions</Button>}
      </div>}
      <div className="flex flex-wrap items-center gap-3"><Button variant="outline" onClick={() => void loadModels()}><RefreshCw className={`mr-2 h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />{busy ? 'Checking…' : provider === 'ollama' ? 'Retry detection' : 'Test connection & refresh models'}</Button>
        {discovery && <span className="text-xs text-muted-foreground">{discovery.models.length} models · {discovery.cached ? 'cached' : 'updated'} {new Date(discovery.fetchedAt).toLocaleTimeString()}</span>}</div>
      <ModelList models={modelOptions} enabled={enabled} defaultModel={model} disabled={busy || disabled}
        discoveredIds={discovery?.models.map(item => item.id)}
        onEnabled={editEnabled}
        onDefault={id => { setModel(id); change(); }} />
      <details className="rounded-xl border border-white/10 p-4"><summary className="cursor-pointer text-sm text-muted-foreground">Add a model ID manually</summary>
        <p className="mt-2 text-xs text-muted-foreground">Only use this for an existing model missing from discovery, or when the provider cannot list models. Enter its exact ID. This does not create, download, or verify a model.</p>
        <label className="mt-3 block text-sm text-muted-foreground space-y-2">Custom model ID<input className={settingsInputClass} value={manualModel} onChange={e => setManualModel(e.target.value)} placeholder="Paste an exact model ID from the provider" /></label>
        <Button className="mt-3" variant="outline" disabled={!canAddModel} onClick={addModel}>Add custom model ID</Button>
      </details>
      {provider === 'anthropic' && <label className="block text-sm text-muted-foreground space-y-2">Workspace ID
        <span className="block text-xs">Needed only for a key made for a whole organization. Leave it empty for a key made inside a workspace. Find the ID in the Anthropic Console under Workspaces.</span>
        <input className={settingsInputClass} value={workspaceId} placeholder="wrkspc_…" onChange={e => { setWorkspaceId(e.target.value); change(); }} /></label>}
      <label className="flex gap-2 text-sm text-muted-foreground"><input type="checkbox" checked={makeDefault} onChange={e => { setMakeDefault(e.target.checked); change(); }} />Use as default provider and model</label>
      <Button variant="primary" disabled={!model.trim() || (!!onboarding && !enabled.length)} onClick={() => void save()}>{`Save ${providerCatalog.find(p => p.id === provider)!.name}`}</Button>
    </fieldset>
    {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
    {message && <p role="status" className="text-sm text-emerald-300">{message}</p>}
    <p className="text-xs text-muted-foreground">Keys are encrypted with your operating system’s secure storage. Settings: {snapshot.storagePath}</p>
  </div>;
}


/** Keep each visited provider form mounted so credentials and model selections survive tab switches. */
export const ProviderSettings = forwardRef<ProviderSettingsHandle, Props>(function ProviderSettings({ snapshot, onSaved, onDirty, onboarding, disabled }, ref) {
  const initialProvider = providerCatalog.find(provider => provider.id === snapshot.defaultProvider)?.id ?? 'openai';
  const [provider, setProvider] = useState<ProviderId>(initialProvider);
  const [visited, setVisited] = useState<ProviderId[]>([initialProvider]);
  const [drafts, setDrafts] = useState<ProviderId[]>([]);
  const [saving, setSaving] = useState(false);
  const saves = useRef(new Map<ProviderId, SaveProvider>());
  const draftIds = useRef(new Set<ProviderId>());
  const registerSave = useCallback((id: ProviderId, save: SaveProvider | null) => {
    if (save) saves.current.set(id, save); else saves.current.delete(id);
  }, []);
  const updateDirty = useCallback((id: ProviderId, dirty: boolean) => {
    if (dirty) draftIds.current.add(id); else draftIds.current.delete(id);
    setDrafts([...draftIds.current]);
    onDirty(draftIds.current.size > 0);
  }, [onDirty]);
  useImperativeHandle(ref, () => ({
    async saveAll() {
      setSaving(true);
      try {
        for (const id of [...draftIds.current]) {
          if (!await saves.current.get(id)?.()) { setProvider(id); return false; }
        }
        return !(await fetchSettingsSnapshot()).needsSetup;
      } finally { setSaving(false); }
    },
  }));
  return <div className="space-y-6">
    <div><h2 className="text-xl font-semibold text-white">{onboarding ? 'Or add an API provider' : 'Models & providers'}</h2>
      <p className="mt-2 text-sm text-muted-foreground">Connect as many providers as you like. Switch between them freely — your keys and model selections stay here until you save.</p></div>
    <LockedKeysNotice snapshot={snapshot} disabled={disabled || saving} onSaved={onSaved} />
    <div className="grid grid-cols-[repeat(auto-fit,minmax(8rem,1fr))] gap-3">{[
      { label: 'Saved providers', value: snapshot.providers.length, icon: KeyRound },
      { label: 'Enabled models', value: snapshot.providers.reduce((n,p) => n + (p.enabledModels?.length ?? 1), 0), icon: Cpu },
      { label: 'Credential storage', value: snapshot.secureStorage ? 'Protected' : 'Session only', icon: ShieldCheck },
    ].map(item => <div key={item.label} className="rounded-2xl border border-white/10 bg-white/[0.02] p-4"><item.icon className="mb-3 h-4 w-4 text-indigo-300" /><p className="text-xl font-semibold text-white">{item.value}</p><p className="mt-1 text-xs text-muted-foreground">{item.label}</p></div>)}</div>
    <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-2" aria-label="Providers">
      {providerCatalog.map(p => <button key={p.id} type="button" disabled={saving || disabled} aria-pressed={provider === p.id}
        onClick={() => { setProvider(p.id); setVisited(ids => ids.includes(p.id) ? ids : [...ids, p.id]); }}
        className={`rounded-xl border p-3 text-left text-sm transition ${provider === p.id ? 'border-indigo-500/60 bg-indigo-500/15 text-indigo-200' : 'border-white/10 bg-white/[0.02] text-white hover:bg-white/[0.05]'}`}>
        <span className="mb-3 inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white/5 text-indigo-300">{p.id === 'ollama' ? <Server className="h-4 w-4" /> : <Cpu className="h-4 w-4" />}</span><span className="block font-medium">{p.name}</span><span className="mt-1 block text-xs text-muted-foreground">{drafts.includes(p.id) ? 'Unsaved changes' : snapshot.defaultProvider === p.id ? 'Default' : snapshot.providers.some(s => s.id === p.id) ? 'Configured' : p.id === 'ollama' ? 'Run locally' : 'Set up'}</span>
      </button>)}
    </div>
    {visited.map(id => <div key={id} hidden={id !== provider}><ProviderForm provider={id} active={id === provider} snapshot={snapshot} onboarding={onboarding} disabled={disabled || saving} onSaved={onSaved}
      onDirty={dirty => updateDirty(id, dirty)} registerSave={registerSave} /></div>)}
    {drafts.length > 0 && <p className="text-xs text-amber-300" role="status">Unsaved providers: {drafts.map(id => providerCatalog.find(p => p.id === id)!.name).join(', ')}. Save each provider, or use Save all & finish setup.</p>}
  </div>;
});
