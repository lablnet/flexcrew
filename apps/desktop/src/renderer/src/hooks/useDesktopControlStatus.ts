import { useCallback, useEffect, useState } from 'react';
import type { DesktopControlState, DesktopPermissionStatus } from '@flexcrew/core/types/desktopControl.js';

export interface DesktopControlSnapshot {
  available: boolean;
  permissions: DesktopPermissionStatus;
  state: DesktopControlState;
  appPermissions: {
    version: 1;
    alwaysAllowedApps: string[];
    blockedApps: string[];
  };
}

export function useDesktopControlStatus() {
  const [snapshot, setSnapshot] = useState<DesktopControlSnapshot | null>(null);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const next = await window.agentApi.getDesktopControlStatus();
      setSnapshot(next);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const requestPermissions = useCallback(
    async (kinds: Array<'screen' | 'accessibility'>) => {
      await window.agentApi.requestDesktopControlPermissions(kinds);
      await refresh();
    },
    [refresh]
  );

  const revokeApp = useCallback(
    async (appId: string) => {
      await window.agentApi.revokeDesktopApp(appId);
      await refresh();
    },
    [refresh]
  );

  const unblockApp = useCallback(
    async (appId: string) => {
      await window.agentApi.unblockDesktopApp(appId);
      await refresh();
    },
    [refresh]
  );

  return { snapshot, loading, refresh, requestPermissions, revokeApp, unblockApp };
}
