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
  const reloadIntegrations = useCallback(() => run(() => window.agentApi.reloadIntegrations()), [run]);
  const addPluginDirectory = useCallback(() => run(() => window.agentApi.addPluginDirectory()), [run]);
  const togglePlugin = useCallback(
    (root: string, enabled: boolean, revision: string) => run(() => window.agentApi.togglePlugin(root, enabled, revision)),
    [run],
  );
  return { snapshot, busy, error, run, reloadIntegrations, addPluginDirectory, togglePlugin };
}
