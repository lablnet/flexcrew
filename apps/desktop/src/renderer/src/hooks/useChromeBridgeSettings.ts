import { useCallback, useEffect, useState } from 'react';
import type {
  BrowserBackendMode,
  BrowserStoreSnapshot,
  ChromeBridgeStatus,
} from '@flexcrew/core/types/browserProfiles.js';
import type { BrowserSettingsConfirm, BrowserSettingsFeedback } from './useBrowserSettingsFeedback.js';
import { useGuardedState } from './useGuardedState.js';

const UNINSTALL_CONFIRM: BrowserSettingsConfirm = {
  title: 'Uninstall the Chrome native host?',
  description:
    'FlexCrew will remove its Native Messaging Host manifests. The Chrome extension stops connecting until you install the host again.',
  confirmLabel: 'Uninstall',
};

interface Options {
  setSnapshot: (snapshot: BrowserStoreSnapshot) => void;
  feedback: BrowserSettingsFeedback;
}

/** Chrome bridge card: backend choice, native host install/uninstall (confirmed) and bridged tabs. */
export function useChromeBridgeSettings({ setSnapshot, feedback }: Options) {
  const { runAction, reportError, setNotice } = feedback;
  const [bridgeStatus, setBridgeStatus] = useGuardedState<ChromeBridgeStatus | null>(null);
  const [extensionIdInput, setExtensionIdInput] = useState('');
  const [confirmingUninstall, setConfirmingUninstall] = useState(false);

  const reloadStatus = useCallback(async () => {
    try {
      setBridgeStatus(await window.agentApi.getChromeBridgeStatus());
    } catch (err) {
      reportError(err);
    }
  }, [reportError, setBridgeStatus]);

  useEffect(() => {
    void reloadStatus();
    return window.agentApi.onChromeBridgeStatus((status) => setBridgeStatus(status));
  }, [reloadStatus, setBridgeStatus]);

  const setBackendMode = useCallback(
    (mode: BrowserBackendMode) =>
      runAction('backend', async () => {
        setSnapshot(await window.agentApi.setBrowserBackendMode(mode));
      }),
    [runAction, setSnapshot]
  );

  const installNativeHost = useCallback(
    () =>
      runAction('install-host', async () => {
        const { result, status } = await window.agentApi.installChromeNativeHost(extensionIdInput);
        setBridgeStatus(status);
        setNotice(
          result.installed.length > 0
            ? `Installed Native Host for: ${result.installed.join(', ')}.`
            : 'Native Host manifest created.'
        );
      }),
    [extensionIdInput, runAction, setBridgeStatus, setNotice]
  );

  const requestUninstall = useCallback(() => setConfirmingUninstall(true), []);
  const cancelConfirm = useCallback(() => setConfirmingUninstall(false), []);
  const acceptConfirm = useCallback(() => {
    setConfirmingUninstall(false);
    void runAction('uninstall-host', async () => {
      const { status } = await window.agentApi.uninstallChromeNativeHost();
      setBridgeStatus(status);
      setNotice('Removed Chrome Native Messaging Host manifests.');
    });
  }, [runAction, setBridgeStatus, setNotice]);

  const refreshChromeTabs = useCallback(
    () =>
      runAction('refresh-tabs', async () => {
        await window.agentApi.refreshChromeBridgeTabs();
        setBridgeStatus(await window.agentApi.getChromeBridgeStatus());
      }),
    [runAction, setBridgeStatus]
  );

  const focusChromeTab = useCallback(
    (tabId: number) =>
      runAction('focus-tab', async () => {
        await window.agentApi.selectChromeBridgeTab(tabId);
      }),
    [runAction]
  );

  return {
    bridgeStatus,
    extensionIdInput,
    setExtensionIdInput,
    reloadStatus,
    setBackendMode,
    installNativeHost,
    requestUninstall,
    refreshChromeTabs,
    focusChromeTab,
    confirm: confirmingUninstall ? UNINSTALL_CONFIRM : null,
    acceptConfirm,
    cancelConfirm,
  };
}
