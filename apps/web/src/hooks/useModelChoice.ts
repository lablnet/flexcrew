import { useCallback, useEffect, useMemo, useState } from 'react';
import { PROVIDERS } from '../lib/models.js';
import type { ProviderKeyView } from '../lib/types.js';

const STORAGE_KEY = 'flexcrew.model';

function readStored(): string | null {
  try { return localStorage.getItem(STORAGE_KEY); } catch { return null; }
}

export interface ModelChoice {
  /** `provider:model`, or null when no provider is configured yet. */
  model: string | null;
  setModel: (model: string) => void;
  /** Providers the user can pick (those with saved credentials). */
  available: typeof PROVIDERS;
  /** False until a model name is filled in (providers without suggestions start empty). */
  complete: boolean;
}

/** The model for new messages: remembered per browser, constrained to providers the user has configured. */
export function useModelChoice(keys: readonly ProviderKeyView[], chatModel: string | null | undefined): ModelChoice {
  const available = useMemo(() => PROVIDERS.filter((provider) => keys.some((key) => key.provider === provider.id)), [keys]);
  const [model, setModelState] = useState<string | null>(readStored);

  // A chat remembers the model it last used; selecting it shows the same model in the picker.
  useEffect(() => { if (chatModel) setModelState(chatModel); }, [chatModel]);

  const valid = model && available.some((provider) => model.startsWith(`${provider.id}:`)) ? model : null;
  const resolved = valid ?? (available[0] ? `${available[0].id}:${available[0].models[0] ?? ''}` : null);

  const setModel = useCallback((next: string) => {
    setModelState(next);
    try { localStorage.setItem(STORAGE_KEY, next); } catch { /* private mode: keep it in memory only */ }
  }, []);

  return { model: resolved, setModel, available, complete: resolved !== null && !resolved.endsWith(':') };
}
