import { useCallback, useState } from 'react';
import type { SettingsSnapshot } from '@flexcrew/core/services/settings/types.js';
import type { MarketDataSettings } from '@flexcrew/core/types/financeMarkets.js';
import { marketKeyStatus } from '../lib/marketSettingsView.js';
import { usePreferencesDraft } from './usePreferencesDraft.js';

interface UseMarketDataSettingsOptions {
  snapshot: SettingsSnapshot;
  onSaved: (next: SettingsSnapshot) => void;
  onDirty: (dirty: boolean) => void;
}

/**
 * Headless state for Settings → Market data. The API key is write-only: it is sent once with
 * the save and never read back, so the renderer only ever knows whether one is saved.
 */
export function useMarketDataSettings({ snapshot, onSaved, onDirty }: UseMarketDataSettingsOptions) {
  const prefs = usePreferencesDraft({ snapshot, onSaved, onDirty, saveErrorFallback: 'Could not save market data settings.' });
  const [apiKey, setApiKeyText] = useState('');
  const [removeKey, setRemoveKeyFlag] = useState(false);
  const savedProvider = snapshot.preferences.marketPriceProvider;
  const provider = prefs.draft.marketPriceProvider;
  const { update, markChanged } = prefs;

  const setProvider = useCallback((value: MarketDataSettings['priceProvider']) => update('marketPriceProvider', value), [update]);
  const setApiKey = useCallback((value: string) => {
    setApiKeyText(value);
    if (value) setRemoveKeyFlag(false);
    markChanged();
  }, [markChanged]);
  const setRemoveKey = useCallback((value: boolean) => {
    setRemoveKeyFlag(value);
    if (value) setApiKeyText('');
    markChanged();
  }, [markChanged]);

  const save = useCallback(async () => {
    const ok = await prefs.saveWithSecrets({ marketApiKey: apiKey.trim() || undefined, removeMarketApiKey: removeKey });
    if (ok) {
      setApiKeyText('');
      setRemoveKeyFlag(false);
    }
  }, [prefs, apiKey, removeKey]);

  const hasSavedKey = snapshot.hasMarketApiKey && provider === savedProvider;
  return {
    ...prefs,
    save,
    apiKey,
    setApiKey,
    removeKey,
    setRemoveKey,
    setProvider,
    hasSavedKey,
    needsKey: provider !== 'none',
    keyStatus: marketKeyStatus(provider, savedProvider, snapshot.hasMarketApiKey),
  };
}
