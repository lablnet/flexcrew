import { useCallback } from 'react';
import type { SettingsSnapshot } from '@flexcrew/core/services/settings/types.js';
import type { MarketDataSettings } from '@flexcrew/core/types/financeMarkets.js';
import { marketKeyStatus } from '../lib/marketSettingsView.js';
import { usePreferencesDraft } from './usePreferencesDraft.js';
import { useWriteOnlySecret } from './useWriteOnlySecret.js';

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
  const key = useWriteOnlySecret(prefs.markChanged);
  const savedProvider = snapshot.preferences.marketPriceProvider;
  const provider = prefs.draft.marketPriceProvider;
  const { update } = prefs;

  const setProvider = useCallback((value: MarketDataSettings['priceProvider']) => update('marketPriceProvider', value), [update]);

  const save = useCallback(async () => {
    const ok = await prefs.saveWithSecrets({ marketApiKey: key.typed, removeMarketApiKey: key.remove });
    if (ok) key.reset();
  }, [prefs, key]);

  const hasSavedKey = snapshot.hasMarketApiKey && provider === savedProvider;
  return {
    ...prefs,
    save,
    apiKey: key.value,
    setApiKey: key.setValue,
    removeKey: key.remove,
    setRemoveKey: key.setRemove,
    setProvider,
    hasSavedKey,
    needsKey: provider !== 'none',
    keyStatus: marketKeyStatus(provider, savedProvider, snapshot.hasMarketApiKey),
  };
}
