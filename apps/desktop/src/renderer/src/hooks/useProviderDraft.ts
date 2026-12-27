import { useEffect, useRef, useState } from 'react';
import { providerCatalog, type ModelDiscovery, type ModelOption, type ProviderId, type SettingsSnapshot } from '@flexcrew/core/services/settings/types.js';
import type { OllamaDetection } from '../../../shared/types/settings.js';
import { useOllamaDetection } from './useOllamaDetection.js';
import { ipcErrorMessage } from '../lib/ipcError.js';

interface ProviderDraftOptions {
  provider: ProviderId;
  snapshot: SettingsSnapshot;
  active: boolean;
  disabled?: boolean;
  onSaved: (snapshot: SettingsSnapshot) => void;
  onDirty: (dirty: boolean) => void;
}

/** Discovered metadata takes priority over saved labels and manually added IDs. */
function mergeModelOptions(names: Record<string, string> = {}, ids: string[], discovered: ModelOption[] = []): ModelOption[] {
  const models = new Map(Object.entries(names).map(([id, name]) => [id, { id, name }]));
  for (const id of ids) if (id && !models.has(id)) models.set(id, { id, name: id });
  for (const model of discovered) models.set(model.id, model);
  return [...models.values()];
}

/** Own one provider's unsaved inputs, model discovery and save lifecycle. */
export function useProviderDraft({ provider, snapshot, active, disabled, onSaved, onDirty }: ProviderDraftOptions) {
  const current = snapshot.providers.find(p => p.id === provider);
  const [endpoint, setEndpoint] = useState('');
  const [model, setModel] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [removeKey, setRemoveKey] = useState(false);
  const [sessionOnly, setSessionOnly] = useState(!snapshot.secureStorage);
  const [makeDefault, setMakeDefault] = useState(snapshot.defaultProvider === provider);
  const [discovery, setDiscovery] = useState<ModelDiscovery | null>(null);
  const [ollama, setOllama] = useState<OllamaDetection | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [enabledModels, setEnabledModels] = useState<string[] | null>(null);
  const [workspaceId, setWorkspaceId] = useState('');
  const [manualModel, setManualModel] = useState('');
  const [customModels, setCustomModels] = useState<string[]>([]);
  const enabled = enabledModels ?? discovery?.models.map(m => m.id) ?? (model ? [model] : []);
  const modelOptions = mergeModelOptions(current?.modelNames, [...customModels, ...enabled, model], discovery?.models);
  const request = useRef(0);
  const dirty = useRef(false);
  const change = () => { dirty.current = true; onDirty(true); setMessage(''); };

  const savedSignature = JSON.stringify(current);
  useEffect(() => { if (!dirty.current) setMakeDefault(snapshot.defaultProvider === provider); }, [snapshot.defaultProvider, provider]);
  useEffect(() => {
    if (dirty.current) return;
    setEndpoint(current?.endpoint ?? providerCatalog.find(p => p.id === provider)!.endpoint);
    setModel(current?.model ?? ''); setApiKey(''); setRemoveKey(false);
    setManualModel(''); setCustomModels([]);
    setSessionOnly(current?.source === 'session' || !snapshot.secureStorage);
    setMakeDefault(snapshot.defaultProvider === provider);
    setBusy(false); setDiscovery(null); setOllama(null); setError(''); setMessage(''); setEnabledModels(current?.enabledModels ?? null); setWorkspaceId(current?.workspaceId ?? '');
    dirty.current = false; onDirty(false);
    request.current++;
    return () => { request.current++; };
  }, [provider, savedSignature]);

  const acceptOllama = (result: OllamaDetection) => {
    setOllama(result);
    if (result.endpoint) setEndpoint(result.endpoint);
    if (result.state === 'running') {
      setDiscovery({ models: result.models, fetchedAt: new Date().toISOString(), cached: false });
      setModel(previous => previous || result.models[0]?.id || '');
    } else {
      setDiscovery(null);
    }
  };
  useOllamaDetection(active && provider === 'ollama' && !busy && !disabled, endpoint, acceptOllama);

  useEffect(() => {
    if (dirty.current) return;
    const token = request.current;
    if (provider !== 'ollama' && current?.hasKey) {
      void window.agentApi.discoverModels(provider).then(result => {
        if (token === request.current) setDiscovery(result);
      }).catch(() => { if (token === request.current) setMessage('Refresh models to check this provider.'); });
    }
  }, [provider, savedSignature]);

  const loadModels = async () => {
    setBusy(true); setError(''); setMessage('');
    const token = ++request.current;
    try {
      if (provider === 'ollama') {
        const status = await window.agentApi.detectOllama(endpoint);
        if (token === request.current) acceptOllama(status);
        return;
      }
      // An organization-level Anthropic key lists models only with its workspace ID, so send the one typed here.
      const result = await window.agentApi.discoverModels(provider, endpoint, apiKey, true, provider === 'anthropic' ? workspaceId : undefined);
      if (token === request.current) {
        setDiscovery(result);
        setMessage(`${result.models.length} models available. Connection verified.`);
        if (!model && result.models[0]) { setModel(result.models[0].id); change(); }
      }
    } catch (e) { if (token === request.current) setError(ipcErrorMessage(e, 'Could not fetch models.')); }
    finally { if (token === request.current) setBusy(false); }
  };

  const save = async (): Promise<boolean> => {
    setBusy(true); setError(''); setMessage('');
    try {
      const latest = await window.agentApi.getSettings();
      const modelContextWindows = discovery ? Object.fromEntries(discovery.models.flatMap(item => item.contextWindow ? [[item.id, item.contextWindow]] : [])) : undefined;
      const next = await window.agentApi.saveProvider({ id: provider, endpoint, model: enabled.includes(model) ? model : enabled[0] ?? model, enabledModels: enabled, modelNames: Object.fromEntries(modelOptions.map(m => [m.id, m.name])), modelContextWindows, workspaceId, apiKey: apiKey || undefined, removeKey, sessionOnly, makeDefault, revision: latest.revision });
      setApiKey(''); dirty.current = false; onDirty(false); onSaved(next);
      setMessage(`${providerCatalog.find(p => p.id === provider)!.name} saved. You can configure another provider or finish setup.`);
      return true;
    } catch (e) { setError(ipcErrorMessage(e, 'Could not save provider.')); return false; }
    finally { setBusy(false); }
  };

  const editEndpoint = (value: string) => {
    request.current++;
    setEndpoint(value);
    setDiscovery(null);
    change();
  };
  const editKey = (value: string) => {
    request.current++;
    setApiKey(value);
    setRemoveKey(false);
    setDiscovery(null);
    change();
  };
  const editEnabled = (ids: string[]) => {
    setEnabledModels(ids);
    if (ids.length && !ids.includes(model)) setModel(ids[0]);
    change();
  };
  const customId = manualModel.trim();
  const canAddModel = !!customId && !/\s/.test(customId) && customId.length <= 200;
  const addModel = () => {
    if (!canAddModel) return;
    setCustomModels(ids => [...new Set([...ids, customId])]);
    setEnabledModels([...new Set([...enabled, customId])]);
    if (!model) setModel(customId);
    setManualModel('');
    change();
  };

  return { current, endpoint, model, apiKey, removeKey, sessionOnly, makeDefault, discovery, ollama,
    busy, message, error, enabled, modelOptions, workspaceId, manualModel, canAddModel, addModel,
    editEndpoint, editKey, editEnabled, setModel, setRemoveKey, setSessionOnly, setMakeDefault,
    setWorkspaceId, setManualModel, change, loadModels, save };
}
