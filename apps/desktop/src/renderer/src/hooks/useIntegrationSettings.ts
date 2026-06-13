import { useIntegrationRefresh } from './useIntegrationRefresh.js';
import { useCallback, useEffect, useState } from 'react';
import type { IntegrationSnapshot } from '../../../shared/types/settings.js';

export function useIntegrationSettings() {
  const [snapshot, setSnapshot] = useState<IntegrationSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useIntegrationRefresh(busy, setSnapshot);
  const run = useCallback(async (action: () => Promise<IntegrationSnapshot>) => {
    setBusy(true); setError('');
    try { setSnapshot(await action()); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not update integrations.'); }
    finally { setBusy(false); }
  }, []);
  useEffect(() => { void run(() => window.agentApi.getIntegrations()); }, [run]);
  return { snapshot, busy, error, run };
}
