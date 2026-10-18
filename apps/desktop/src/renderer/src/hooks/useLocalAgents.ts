import { useCallback, useEffect, useState } from 'react';
import type { LocalAgentId, SettingsSnapshot } from '@flexcrew/core/services/settings/types.js';
import type { LocalAgentDetection } from '../../../shared/types/settings.js';

export function useLocalAgents(onConnect: (snapshot: SettingsSnapshot) => void) {
  const [detection, setDetection] = useState<LocalAgentDetection>();
  const [error, setError] = useState('');
  const [scanning, setScanning] = useState(false);
  const [connecting, setConnecting] = useState<LocalAgentId>();

  const scan = useCallback(async () => {
    setScanning(true);
    setError('');
    try {
      setDetection(await window.agentApi.detectLocalAgents());
    } catch {
      setError('Could not check installed agents. Try scanning again.');
    } finally {
      setScanning(false);
    }
  }, []);

  useEffect(() => {
    void scan();
  }, [scan]);

  const connect = useCallback(async (id: LocalAgentId) => {
    setConnecting(id);
    setError('');
    try {
      onConnect(await window.agentApi.connectLocalAgent(id));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not connect the local agent.');
    } finally {
      setConnecting(undefined);
    }
  }, [onConnect]);

  const openHelp = useCallback((id: LocalAgentId) => {
    void window.agentApi.openLocalAgentHelp(id);
  }, []);

  const detected = detection?.agents.filter((agent) => agent.path).length;

  return { detection, detected, error, scanning, connecting, scan, connect, openHelp };
}
