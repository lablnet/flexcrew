import { useCallback, useEffect } from 'react';
import type { BrowserStoreSnapshot } from '@flexcrew/core/types/browserProfiles.js';
import { useBrowserSettingsFeedback } from './useBrowserSettingsFeedback.js';
import { useBrowserProfilesSettings } from './useBrowserProfilesSettings.js';
import { useBrowserImportSettings } from './useBrowserImportSettings.js';
import { useSitePermissionSettings } from './useSitePermissionSettings.js';
import { useChromeBridgeSettings } from './useChromeBridgeSettings.js';
import { useGuardedState } from './useGuardedState.js';

/**
 * Composes Settings → Browser & network: one shared store snapshot and feedback
 * state, plus one hook per card (profiles & cookies, import, site permissions,
 * Chrome bridge). `loading` stays true until the first snapshot arrives.
 */
export function useBrowserSettings() {
  const feedback = useBrowserSettingsFeedback();
  const { reportError, clearError } = feedback;
  const [snapshot, setSnapshotState] = useGuardedState<BrowserStoreSnapshot | null>(null);
  const [loading, setLoading] = useGuardedState(true);
  const setSnapshot = useCallback((next: BrowserStoreSnapshot) => setSnapshotState(next), [setSnapshotState]);

  const loadSnapshot = useCallback(async () => {
    try {
      setSnapshot(await window.agentApi.getBrowserSnapshot());
    } catch (err) {
      reportError(err);
    } finally {
      setLoading(false);
    }
  }, [reportError, setLoading, setSnapshot]);

  useEffect(() => {
    void loadSnapshot();
  }, [loadSnapshot]);

  const profiles = useBrowserProfilesSettings({ snapshot, setSnapshot, feedback });
  const importer = useBrowserImportSettings({
    snapshot,
    setSnapshot,
    feedback,
    refreshCookies: profiles.refreshCookies,
  });
  const permissions = useSitePermissionSettings({ setSnapshot, feedback });
  const bridge = useChromeBridgeSettings({ setSnapshot, feedback });
  const { reloadDetected } = importer;
  const { reloadStatus } = bridge;

  /** Retry every initial load after an error. */
  const reload = useCallback(async () => {
    clearError();
    await Promise.all([loadSnapshot(), reloadDetected(), reloadStatus()]);
  }, [clearError, loadSnapshot, reloadDetected, reloadStatus]);

  // At most one destructive action awaits confirmation at a time.
  const confirm = profiles.confirm
    ? { ...profiles.confirm, accept: profiles.acceptConfirm, cancel: profiles.cancelConfirm }
    : bridge.confirm
      ? { ...bridge.confirm, accept: bridge.acceptConfirm, cancel: bridge.cancelConfirm }
      : null;

  return {
    loading,
    confirm,
    snapshot,
    busyAction: feedback.busyAction,
    error: feedback.error,
    notice: feedback.notice,
    reload,
    profiles,
    importer,
    permissions,
    bridge,
  };
}
