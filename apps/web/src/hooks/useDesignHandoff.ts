import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { designHandoffMessage } from '../lib/designHandoff.js';
import type { DesignNode } from '../lib/types.js';
import { useApi } from './useApi.js';
import { errorMessage } from './useAsync.js';
import { useModelChoice } from './useModelChoice.js';
import { useProviderKeys } from './useProviderKeys.js';

/** "Code it": starts a Code chat whose first message is the design, then opens that chat. */
export function useDesignHandoff() {
  const api = useApi();
  const navigate = useNavigate();
  const keys = useProviderKeys();
  const choice = useModelChoice(keys.keys, null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const codeIt = useCallback(async (title: string, nodes: readonly DesignNode[]) => {
    if (!choice.model || !choice.complete) { setError('Add an API key and choose a model in Settings first.'); return; }
    setBusy(true); setError(null);
    try {
      const chat = await api.createChat({ title: `Build: ${title}`.slice(0, 120), model: choice.model });
      await api.startRun(chat.id, { message: designHandoffMessage(title, nodes), model: choice.model, mode: 'code' });
      navigate(`/c/${chat.id}`);
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }, [api, choice.model, choice.complete, navigate]);

  return { codeIt, busy, error };
}
