import { useEffect, useMemo, useRef, useState } from 'react';
import type { SettingsSnapshot } from '@flexcrew/core/services/settings/types.js';
import { isCloudModelName, localModelEndpoint, privacyStatus, privateModeNeedsProbe, type PrivateModeReadiness } from '@flexcrew/core/services/privacy/policy.js';
import { usePreferencesDraft } from './usePreferencesDraft.js';
import { useSettingsSnapshot } from './useSettingsSnapshot.js';
import { dispatchAppCommand } from '../lib/appCommands.js';
import { ipcErrorMessage } from '../lib/ipcError.js';
import { RESTART_WAIT_MS, privateModeOffInput } from '../lib/privateMode.js';

interface Options { snapshot: SettingsSnapshot; onSaved(next: SettingsSnapshot): void; onDirty(dirty: boolean): void }

/** Model readiness and privacy edits live outside the presentational Settings page. */
export function usePrivacySettings(options: Options) {
  const form = usePreferencesDraft({ ...options, saveErrorFallback: 'Could not save privacy settings.' });
  const choices = useMemo(() => options.snapshot.providers.filter(provider => localModelEndpoint(provider)).flatMap(provider =>
    (provider.enabledModels ?? [provider.model]).filter(model => !isCloudModelName(model))
      .map(model => ({ id: `${provider.id}:${model}`, label: `${provider.id === 'ollama' ? 'Ollama' : 'Local compatible server'} · ${provider.modelNames?.[model] ?? model}` }))), [options.snapshot.providers]);
  const selectedModel = form.draft.privateModel || choices[0]?.id || '';
  const [readiness, setReadiness] = useState<PrivateModeReadiness>();
  const [checking, setChecking] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [blockedSites, setBlockedSites] = useState<string[]>([]);
  const isPrivateActive = options.snapshot.preferences.privateMode;
  useEffect(() => {
    if (!isPrivateActive) {
      setBlockedSites([]);
      return;
    }
    let cancelled = false;
    const refresh = () => { void window.agentApi.getPrivateBlockedSites().then(sites => { if (!cancelled) setBlockedSites(sites); }, () => {}); };
    refresh();
    const timer = setInterval(refresh, 3000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [isPrivateActive]);
  useEffect(() => {
    let cancelled = false;
    setReadiness(undefined);
    if (!selectedModel) { setChecking(false); return; }
    setChecking(true);
    window.agentApi.getPrivateModeReadiness(selectedModel).then(result => {
      if (!cancelled) setReadiness(result);
    }, error => {
      if (!cancelled) setReadiness({ ready: false, model: selectedModel, message: ipcErrorMessage(error, 'Could not check the local model.') });
    }).finally(() => { if (!cancelled) setChecking(false); });
    return () => { cancelled = true; };
  }, [selectedModel, attempt, options.snapshot.revision]);

  const setEnabled = (enabled: boolean) => {
    if (enabled && (!readiness?.ready || checking || readiness.model !== selectedModel)) return;
    form.update('privateModel', selectedModel);
    form.update('privateMode', enabled);
  };

  const canEnable = !!readiness?.ready && readiness.model === selectedModel && !checking;
  const setBrowserAccess = (value: string) => {
    if (value === 'blocked' || value === 'sites' || value === 'all') {
      form.update('privateBrowserAccess', value);
    }
  };

  return {
    ...form, choices, selectedModel, readiness, checking,
    canEnable,
    toggleDisabled: form.busy || (!form.draft.privateMode && !canEnable),
    sitesText: form.draft.privateBrowserSites.join('\n'),
    setBrowserAccess,
    // Only turning private mode on, or switching its model, needs the local server running.
    saveBlocked: privateModeNeedsProbe(options.snapshot.preferences, { privateMode: form.draft.privateMode, privateModel: selectedModel })
      && !canEnable,
    setEnabled, retry: () => setAttempt(value => value + 1),
    selectModel: (id: string) => { form.update('privateModel', id); setReadiness(undefined); },
    setSites: (text: string) => form.update('privateBrowserSites', text.split('\n')),
    status: privacyStatus(options.snapshot.preferences),
    blockedSitesLabel: blockedSites.join(', '),
  };
}

/**
 * Rail indicator for private mode. Clicking it asks before turning the mode off, because the change
 * restarts the app. The save goes through the same host route as Settings → Privacy, so the host's
 * idle check and revision check still apply.
 */
export function usePrivateModeBadge() {
  const { snapshot } = useSettingsSnapshot();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const close = () => { if (!busy) { setConfirming(false); setError(''); } };
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const turnOff = async () => {
    if (!snapshot || busy) return;
    setBusy(true);
    setError('');
    try {
      await window.agentApi.savePreferences(privateModeOffInput(snapshot.preferences, snapshot.revision));
      // The host relaunches the app. If the window is still here after a while, the restart did not happen.
      timer.current = setTimeout(() => { setBusy(false); setError('FlexCrew did not restart. Private mode is now off for the next launch; quit and reopen the app to apply it.'); }, RESTART_WAIT_MS);
    } catch (e: unknown) {
      setError(ipcErrorMessage(e, 'Could not turn off private mode.'));
      setBusy(false);
    }
  };
  return {
    label: snapshot ? privacyStatus(snapshot.preferences) : '',
    confirming, busy, error, close, turnOff,
    open: () => setConfirming(true),
    openSettings: () => { setConfirming(false); dispatchAppCommand({ type: 'open-settings', section: 'privacy' }); },
  };
}
