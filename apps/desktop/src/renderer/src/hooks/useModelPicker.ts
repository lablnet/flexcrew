import { useCallback, useEffect, useState } from 'react';
import type { ProviderId } from '@flexcrew/core/services/settings/types.js';
import { isLocalAgent, providerNeedsKey } from '@flexcrew/core/services/settings/types.js';
import { useSettingsSnapshot, setSettingsSnapshot } from './useSettingsSnapshot.js';

export interface ModelPickerGroup {
  id: ProviderId;
  models: Array<{ id: string; name: string }>;
}

/** State, model discovery, and provider switching logic for ModelPicker. */
export function useModelPicker(model?: string, disabled?: boolean) {
  const [activeModel, setActiveModel] = useState(model ?? '');
  const selectedModel = model ?? activeModel;
  const { snapshot: settings, error: settingsError } = useSettingsSnapshot();
  const [groups, setGroups] = useState<ModelPickerGroup[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [processing, setProcessing] = useState(false);
  const [modelOpen, setModelOpen] = useState(false);

  useEffect(() => {
    let active = true;
    const unsubscribe = window.agentApi.onState((state) => {
      setActiveModel(state.model);
      setProcessing(state.processing);
    });
    void window.agentApi
      .getState()
      .then((state) => {
        if (active && state) {
          setActiveModel(state.model);
          setProcessing(state.processing);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
      unsubscribe();
    };
  }, [model]);

  useEffect(() => {
    let active = true;
    if (!settings) return;
    const snapshot = settings;
    void (async () => {
      const results = await Promise.all(
        snapshot.providers
          .filter((p) => p.hasKey || !providerNeedsKey(p.id))
          .map(async (provider) => {
            const configured = provider.enabledModels;
            const legacyLocalDefault =
              isLocalAgent(provider.id) && configured?.length === 1 && configured[0] === 'default';
            if (configured !== undefined && !legacyLocalDefault) {
              return {
                id: provider.id,
                models: configured.map((id) => ({ id, name: provider.modelNames?.[id] ?? id })),
              };
            }
            try {
              return { id: provider.id, models: (await window.agentApi.discoverModels(provider.id)).models };
            } catch {
              return {
                id: provider.id,
                models: provider.model ? [{ id: provider.model, name: provider.model }] : [],
              };
            }
          }),
      );
      if (active) setGroups(results);
    })();
    return () => {
      active = false;
    };
  }, [settings]);

  const providerId = selectedModel.split(':')[0] as ProviderId;
  const group = groups.find((item) => item.id === providerId);
  const modelId = selectedModel.slice(selectedModel.indexOf(':') + 1);
  const blocked = busy || disabled || processing;

  const switchModel = useCallback(
    async (id: ProviderId, nextModel: string): Promise<boolean> => {
      if (blocked) return false;
      if (`${id}:${nextModel}` === selectedModel) return true;
      setBusy(true);
      setError('');
      try {
        const latest = await window.agentApi.getSettings();
        const provider = latest.providers.find((item) => item.id === id);
        const legacyLocalDefault =
          isLocalAgent(id) && provider?.enabledModels?.length === 1 && provider.enabledModels[0] === 'default';
        if (!provider || (!legacyLocalDefault && provider.enabledModels && !provider.enabledModels.includes(nextModel))) {
          throw new Error('Enable this model in Settings before selecting it.');
        }
        setSettingsSnapshot(
          await window.agentApi.saveProvider({
            id,
            endpoint: provider.endpoint,
            model: nextModel,
            revision: latest.revision,
            makeDefault: true,
          }),
        );
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not switch models.');
        return false;
      } finally {
        setBusy(false);
      }
    },
    [blocked, selectedModel],
  );

  const selectProvider = useCallback(
    async (value: string) => {
      const id = value as ProviderId;
      const next = groups.find((item) => item.id === id);
      const saved = settings?.providers.find((item) => item.id === id)?.model;
      const target = next?.models.find((item) => item.id === saved)?.id ?? next?.models[0]?.id;
      if (target && (await switchModel(id, target))) {
        setModelOpen(true);
      }
    },
    [groups, settings, switchModel],
  );

  return {
    settings,
    groups,
    providerId,
    group,
    modelId,
    busy,
    blocked,
    modelOpen,
    setModelOpen,
    error: error || settingsError,
    switchModel,
    selectProvider,
  };
}
