import { visionChoices } from '../lib/visionModels.js';
import { useMemo, useState } from 'react';
import { enabledModelChoices } from '@flexcrew/core/services/settings/chatModel.js';
import { preferenceGroups } from '@flexcrew/core/services/settings/preferences.js';
import type { BrowserProxyChanges } from '@flexcrew/core/services/settings/browserProxies.js';
import type { SettingsSnapshot } from '@flexcrew/core/services/settings/types.js';

function proxyDraft(snapshot: SettingsSnapshot): BrowserProxyChanges {
  const catalog = snapshot.browserProxies;
  return { activeId: catalog?.activeId ?? null, profiles: catalog?.profiles.map(({ hasPassword: _saved, ...profile }) => profile) ?? [] };
}

/** Own the preference draft and publish proxy changes with the same revision as other fields. */
export function usePreferenceSettings({ section, snapshot, onSaved, onDirty }: {
  section: string; snapshot: SettingsSnapshot; onSaved: (value: SettingsSnapshot) => void; onDirty: (value: boolean) => void;
}) {
  const modelChoices = useMemo(() => enabledModelChoices(snapshot), [snapshot]);
  // Flex Pilot looks at screenshots: its field suggests only models that can.
  const visionModelChoices = useMemo(() => visionChoices(modelChoices), [modelChoices]);
  const [draft, setDraft] = useState(snapshot.preferences);
  const [proxies, setProxies] = useState(() => proxyDraft(snapshot));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [changed, setChanged] = useState(false);
  const markChanged = () => { onDirty(true); setChanged(true); setSaved(false); };
  const update = (key: string, value: unknown) => { setDraft(previous => ({ ...previous, [key]: value })); markChanged(); };
  const addProxy = () => {
    const id = crypto.randomUUID();
    setProxies(previous => ({ ...previous, profiles: [...previous.profiles, { id, name: '', url: '', username: '', bypass: '' }] }));
    markChanged();
  };
  const updateProxy = (id: string, patch: Partial<BrowserProxyChanges['profiles'][number]>) => {
    setProxies(previous => ({ ...previous, profiles: previous.profiles.map(profile => profile.id === id ? { ...profile, ...patch } : profile) }));
    markChanged();
  };
  const removeProxy = (id: string) => {
    setProxies(previous => ({ activeId: previous.activeId === id ? null : previous.activeId, profiles: previous.profiles.filter(profile => profile.id !== id) }));
    markChanged();
  };
  const selectProxy = (id: string) => { setProxies(previous => ({ ...previous, activeId: id || null })); markChanged(); };
  const save = async () => {
    setBusy(true); setError('');
    try {
      const result = await window.agentApi.savePreferences({ ...draft, ...(section === 'network' ? { browserProxies: proxies } : {}), revision: snapshot.revision });
      setDraft(result.preferences); setProxies(proxyDraft(result)); onSaved(result); onDirty(false); setChanged(false); setSaved(true);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save settings.'); }
    finally { setBusy(false); }
  };
  const savedPasswords = new Set(snapshot.browserProxies?.profiles.filter(profile => profile.hasPassword).map(profile => profile.id));
  const view = { ...proxies, profiles: proxies.profiles.map(profile => ({ ...profile, hasPassword: savedPasswords.has(profile.id) })) };
  return { draft, modelChoices, visionModelChoices, group: preferenceGroups.find(group => group.id === section)!, busy, error, saved, changed, proxies: view, update, save, addProxy, updateProxy, removeProxy, selectProxy };
}
