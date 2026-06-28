import { useCallback, useState } from 'react';
import type {
  BrowserStoreSnapshot,
  SitePermissionPolicy,
} from '@flexcrew/core/types/browserProfiles.js';
import type { BrowserSettingsFeedback } from './useBrowserSettingsFeedback.js';

interface Options {
  setSnapshot: (snapshot: BrowserStoreSnapshot) => void;
  feedback: BrowserSettingsFeedback;
}

/** Per-site permissions card: the new-rule form and add/update/remove rule actions. */
export function useSitePermissionSettings({ setSnapshot, feedback }: Options) {
  const { runAction } = feedback;
  const [newRulePattern, setNewRulePattern] = useState('');
  const [newRulePolicy, setNewRulePolicy] = useState<SitePermissionPolicy>('ask');

  const addSitePermission = useCallback(
    () =>
      runAction('add-permission', async () => {
        const pattern = newRulePattern.trim();
        if (!pattern) return;
        setSnapshot(await window.agentApi.setBrowserSitePermission(pattern, newRulePolicy));
        setNewRulePattern('');
      }),
    [newRulePattern, newRulePolicy, runAction, setSnapshot]
  );

  const updateSitePermission = useCallback(
    (pattern: string, policy: SitePermissionPolicy) =>
      runAction('update-permission', async () => {
        setSnapshot(await window.agentApi.setBrowserSitePermission(pattern, policy));
      }),
    [runAction, setSnapshot]
  );

  const removeSitePermission = useCallback(
    (pattern: string) =>
      runAction('remove-permission', async () => {
        setSnapshot(await window.agentApi.removeBrowserSitePermission(pattern));
      }),
    [runAction, setSnapshot]
  );

  return {
    newRulePattern,
    setNewRulePattern,
    newRulePolicy,
    setNewRulePolicy,
    addSitePermission,
    updateSitePermission,
    removeSitePermission,
  };
}
