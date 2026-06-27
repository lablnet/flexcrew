import { useEffect, useState } from 'react';
import type { ProviderId } from '@flexcrew/core/services/settings/types.js';
import { allProviderCatalog, isLocalAgent, providerNeedsKey } from '@flexcrew/core/services/settings/types.js';
import { useSettingsSnapshot, setSettingsSnapshot } from '../../hooks/useSettingsSnapshot.js';
import { SearchableSelect } from './SearchableSelect.js';

/** One provider credential unlocks its discovered models throughout the workspace. */
export function ModelPicker({ model, disabled }: { model?: string; disabled?: boolean }) {
  const [activeModel, setActiveModel] = useState(model ?? '');
  const selectedModel = model ?? activeModel;
  const { snapshot: settings, error: settingsError } = useSettingsSnapshot();
  const [groups, setGroups] = useState<Array<{ id: ProviderId; models: Array<{ id: string; name: string }> }>>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [processing, setProcessing] = useState(false);
  const [modelOpen, setModelOpen] = useState(false);
  useEffect(() => {
    let active = true;
    const unsubscribe = window.agentApi.onState(state => { setActiveModel(state.model); setProcessing(state.processing); });
    void window.agentApi.getState().then(state => { if (active && state) { setActiveModel(state.model); setProcessing(state.processing); } }).catch(() => {});
    return () => { active = false; unsubscribe(); };
  }, [model]);
  useEffect(() => {
    let active = true;
    if (!settings) return;
    const snapshot = settings;
    void (async () => {
      const results = await Promise.all(snapshot.providers.filter(p => p.hasKey || !providerNeedsKey(p.id)).map(async provider => {
        const configured = provider.enabledModels;
        const legacyLocalDefault =
          isLocalAgent(provider.id) && configured?.length === 1 && configured[0] === 'default';
        if (configured !== undefined && !legacyLocalDefault) return { id: provider.id, models: configured.map(id => ({ id, name: provider.modelNames?.[id] ?? id })) };
        try { return { id: provider.id, models: (await window.agentApi.discoverModels(provider.id)).models }; }
        catch { return { id: provider.id, models: provider.model ? [{ id: provider.model, name: provider.model }] : [] }; }
      }));
      if (active) setGroups(results);
    })();
    return () => { active = false; };
  }, [settings]);
  const providerId = selectedModel.split(':')[0] as ProviderId;
  const group = groups.find(item => item.id === providerId);
  const modelId = selectedModel.slice(selectedModel.indexOf(':') + 1);
  const blocked = busy || disabled || processing;
  const switchModel = async (id: ProviderId, nextModel: string): Promise<boolean> => {
    if (blocked) return false;
    if (`${id}:${nextModel}` === selectedModel) return true;
    setBusy(true); setError('');
    try {
      const latest = await window.agentApi.getSettings();
      const provider = latest.providers.find(item => item.id === id);
      const legacyLocalDefault =
        isLocalAgent(id) && provider?.enabledModels?.length === 1 && provider.enabledModels[0] === 'default';
      if (!provider || (!legacyLocalDefault && provider.enabledModels && !provider.enabledModels.includes(nextModel))) throw new Error('Enable this model in Settings before selecting it.');
      setSettingsSnapshot(await window.agentApi.saveProvider({ id, endpoint: provider.endpoint, model: nextModel, revision: latest.revision, makeDefault: true }));
      return true;
    } catch (error) { setError(error instanceof Error ? error.message : 'Could not switch models.'); return false; }
    finally { setBusy(false); }
  };
  return <div className="relative flex min-w-0 items-center rounded-xl bg-white/[0.04] px-0.5">
    <SearchableSelect label="Provider" placeholder={settings?.providers.length ? 'Choose provider' : 'Set up provider'} value={providerId}
      disabled={blocked || !groups.length} loading={busy}
      options={groups.map(item => ({ value: item.id, label: allProviderCatalog.find(p => p.id === item.id)!.name,
        description: `${item.models.length} enabled model${item.models.length === 1 ? '' : 's'}`, disabled: !item.models.length }))}
      onSelect={async value => {
        const id = value as ProviderId;
        const next = groups.find(item => item.id === id);
        const saved = settings?.providers.find(item => item.id === id)?.model;
        const target = next?.models.find(item => item.id === saved)?.id ?? next?.models[0]?.id;
        if (target && await switchModel(id, target)) setModelOpen(true);
      }} />
    <span aria-hidden="true" className="text-subtle-dim">/</span>
    <SearchableSelect label="Model" placeholder="Choose model" value={modelId} disabled={blocked || !group?.models.length}
      open={modelOpen} onOpenChange={setModelOpen}
      options={group?.models.map(item => ({ value: item.id, label: item.name, description: item.id === item.name ? undefined : item.id })) ?? []}
      onSelect={value => void switchModel(providerId, value)} />
    {(error || settingsError) && <p role="alert" className="absolute right-0 top-full z-30 mt-2 w-64 rounded-lg border border-white/10 bg-surface-sidebar p-3 text-xs text-rose-300">{error || settingsError}</p>}
  </div>;
}
