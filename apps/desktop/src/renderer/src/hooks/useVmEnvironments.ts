import { useEffect, useState } from 'react';
import type { SettingsSnapshot } from '@flexcrew/core/services/settings/types.js';
import { listVmEnvironments, vmEnvironmentProfileSchema, vmProviderLabels, type VmEnvironmentProfile } from '@flexcrew/core/services/settings/vmEnvironments.js';

type Draft = VmEnvironmentProfile & { environmentText: string };
const draftsFrom = (snapshot: SettingsSnapshot): Draft[] => listVmEnvironments(snapshot.preferences).map(item => ({ ...item, environmentText: item.environment.join('\n') }));

/** Own saved-environment drafts, optimistic revisions and explicit activation outside the view. */
export function useVmEnvironments(snapshot: SettingsSnapshot, onSaved: (snapshot: SettingsSnapshot) => void, onDirty: (dirty: boolean) => void, onBusy: (busy: boolean) => void) {
  const [base, setBase] = useState(snapshot);
  const [drafts, setDrafts] = useState(() => draftsFrom(snapshot));
  const [activeId, setActiveId] = useState(snapshot.preferences.vmActiveEnvironmentId ?? 'default');
  const [selectedId, setSelectedId] = useState(activeId);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => { onDirty(dirty); }, [dirty, onDirty]);
  useEffect(() => {
    if (snapshot.revision === base.revision || dirty) return;
    setBase(snapshot); setDrafts(draftsFrom(snapshot));
    setActiveId(snapshot.preferences.vmActiveEnvironmentId ?? 'default');
    setSelectedId(snapshot.preferences.vmActiveEnvironmentId ?? 'default');
  }, [snapshot, base.revision, dirty]);

  const selected = drafts.find(item => item.id === selectedId) ?? drafts[0]!;
  const changed = () => { setDirty(true); setError(''); setNotice(''); };
  const update = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setDrafts(items => items.map(item => item.id === selected.id ? { ...item, [key]: value } : item));
    changed();
  };
  const uniqueName = (stem: string) => {
    let name = stem; let suffix = 2;
    while (drafts.some(item => item.name.toLowerCase() === name.toLowerCase())) name = `${stem} ${suffix++}`;
    return name;
  };
  const create = (duplicate = false) => {
    const profile = duplicate ? { ...selected, name: uniqueName(`${selected.name.slice(0, 60)} copy`) }
      : { ...vmEnvironmentProfileSchema.parse({ id: 'new', name: uniqueName('New environment') }), environmentText: '' };
    const next = { ...profile, id: crypto.randomUUID() };
    setDrafts(items => [...items, next]); setSelectedId(next.id); changed();
  };
  const remove = () => {
    if (drafts.length < 2 || selected.id === activeId) return;
    if (!window.confirm(`Delete “${selected.name}”? This removes its saved configuration, not its VM or files.`)) return;
    setDrafts(items => items.filter(item => item.id !== selected.id)); setSelectedId(activeId); changed();
  };
  const persist = async (activate: boolean) => {
    setBusy(true); onBusy(true); setError(''); setNotice('');
    try {
      const profiles = drafts.map(({ environmentText, ...item }) => {
        const parsed = vmEnvironmentProfileSchema.safeParse({ ...item, environment: environmentText.split('\n').filter(line => line.trim()) });
        if (!parsed.success) throw new Error(`${item.name || 'Environment'}: ${parsed.error.issues[0]?.message}`);
        return parsed.data;
      });
      const nextActive = activate ? selected.id : activeId;
      const result = await window.agentApi.savePreferences({ ...base.preferences, vmEnvironments: profiles, vmActiveEnvironmentId: nextActive, revision: base.revision });
      setBase(result); setDrafts(draftsFrom(result)); setActiveId(nextActive); setDirty(false); onDirty(false); onSaved(result);
      setNotice(activate ? 'Environment saved and selected for subsequent VM operations.' : 'Environments saved.');
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not save environments. Your changes are still here.'); }
    finally { setBusy(false); onBusy(false); }
  };
  const reset = () => {
    setBase(snapshot); setDrafts(draftsFrom(snapshot));
    const active = snapshot.preferences.vmActiveEnvironmentId ?? 'default';
    setActiveId(active); setSelectedId(active); setDirty(false); setError(''); setNotice('');
  };
  return {
    selected, activeId, selectedId, dirty, busy, error, notice,
    environments: drafts.map(item => ({ id: item.id, name: item.name || 'Unnamed environment', providerLabel: vmProviderLabels[item.provider], active: item.id === activeId })),
    select: setSelectedId, update, create: () => create(), duplicate: () => create(true), remove,
    save: () => persist(false), activate: () => persist(true), reset,
    canRemove: drafts.length > 1 && selected.id !== activeId, canCreate: drafts.length < 50,
    usesContainers: selected.provider !== 'native', usesNative: selected.provider === 'native' || selected.provider === 'auto',
    usesLima: selected.provider === 'lima' || selected.provider === 'auto',
  };
}
