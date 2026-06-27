import { LocalAgentsPanel } from './LocalAgentsPanel.js';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@lablnet/ui';
import { ArrowLeft, Cpu, Plug, Blocks, Settings2, Sparkles, ShieldCheck, Globe, Monitor, Server, Paintbrush, Search } from 'lucide-react';
import type { SettingsSnapshot } from '@flexcrew/core/services/settings/types.js';
import { ProviderSettings, type ProviderSettingsHandle } from './ProviderSettings.js';
import { IntegrationSettings } from './IntegrationSettings.js';
import { PreferenceSettings } from './PreferenceSettings.js';
import { SkillsSettings } from './SkillsSettings.js';
import { DesktopControlSettingsPanel } from './DesktopControlSettingsPanel.js';
import { VmSettings } from './VmSettings.js';
import { AppearanceSettings } from './AppearanceSettings.js';
import { SkeletonList } from '../ui/Skeleton.js';
import { InlineError } from '../ui/InlineError.js';

const groups = [
  { title: 'Personal', items: [
    { id: 'general', name: 'General', icon: Settings2 },
    { id: 'appearance', name: 'Appearance', icon: Paintbrush },
  ] },
  { title: 'Models', items: [
    { id: 'providers', name: 'Models & providers', icon: Cpu },
    { id: 'agent', name: 'Agent & generation', icon: Sparkles },
  ] },
  { title: 'Workspace', items: [
    { id: 'permissions', name: 'Permissions & workspace', icon: ShieldCheck },
    { id: 'desktopControl', name: 'Desktop control', icon: Monitor },
    { id: 'network', name: 'Browser & network', icon: Globe },
  ] },
  { title: 'Extensions', items: [
    { id: 'plugins', name: 'Plugins', icon: Blocks },
    { id: 'skills', name: 'Skills', icon: Sparkles },
    { id: 'connectors', name: 'Connectors', icon: Plug },
    { id: 'virtual-machines', name: 'Virtual machines', icon: Server },
  ] },
] as const;

/** Flat list of sections (for the command palette). */
export const settingsSections = groups.flatMap(g => g.items.map(i => ({ id: i.id, name: i.name })));

export type SectionId = typeof groups[number]['items'][number]['id'];

interface SettingsPageProps {
  initialSection?: SectionId; snapshot: SettingsSnapshot | null; error: string; processing: boolean;
  onClose: () => void; onSaved: (snapshot: SettingsSnapshot) => void; onReload: () => void;
}

/**
 * Full-window settings screen (replaces the old modal). Left rail groups the sections;
 * the right column scrolls the active section. Esc or the back arrow returns to the app.
 */
export function SettingsPage({ initialSection, snapshot, error, processing, onClose, onSaved, onReload }: SettingsPageProps) {
  const [section, setSection] = useState<SectionId>(initialSection ?? 'general');
  const [search, setSearch] = useState('');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [skillChecksBusy, setSkillChecksBusy] = useState(false);
  const providers = useRef<ProviderSettingsHandle>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [saveError, setSaveError] = useState('');

  const discard = () => !dirty || window.confirm('Discard unsaved settings changes?');
  const leave = () => { if (!saving && !skillChecksBusy && discard()) onClose(); };
  const saveAll = async () => {
    setSaving(true); setSaveError('');
    try {
      if (await providers.current?.saveAll()) onClose();
      else setSaveError('Save at least one provider with an enabled model to finish. Check the highlighted provider for any errors.');
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Could not save providers. Your drafts are still available.');
    } finally { setSaving(false); }
  };

  // Each section starts at the top instead of inheriting the previous section's scroll offset.
  useEffect(() => { scroller.current?.scrollTo({ top: 0 }); }, [section]);

  // Escape leaves settings, unless a dropdown/input inside consumed it.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && !event.defaultPrevented) leave(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const query = search.trim().toLowerCase();
  const filtered = groups.map(g => ({ ...g, items: g.items.filter(i => i.name.toLowerCase().includes(query)) })).filter(g => g.items.length);
  const showSaveBar = section === 'providers';

  return (
    <div className="flex h-full min-h-0 bg-surface-sidebar" role="region" aria-label="Settings">
      {(
        <nav aria-label="Settings sections" className="flex w-72 shrink-0 flex-col overflow-y-auto px-4 pb-4 pt-10">
          <button type="button" onClick={leave} aria-label="Back to app" title="Back (Esc)"
            className="mb-4 flex w-fit cursor-pointer items-center gap-2 rounded-lg border-0 bg-transparent px-2 py-1.5 text-sm text-subtle transition hover:bg-white/[0.06] hover:text-white">
            <ArrowLeft className="h-4 w-4" />Back to app
          </button>
          <h1 className="m-0 mb-3 px-2 text-2xl font-semibold text-white">Settings</h1>
          <label className="relative mb-4 block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
            <input aria-label="Search settings" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search"
              className="w-full rounded-full border border-white/10 bg-surface-input py-2 pl-9 pr-3 text-sm text-white outline-none placeholder:text-subtle-dim focus:border-brand/50" />
          </label>
          <div className="space-y-4">
            {filtered.map(group => (
              <div key={group.title}>
                <p className="mb-1 px-2 text-xs font-medium text-subtle-dim">{group.title}</p>
                <div className="space-y-0.5">
                  {group.items.map(item => (
                    <button type="button" key={item.id} disabled={skillChecksBusy} aria-current={section === item.id ? 'page' : undefined}
                      onClick={() => { if (discard()) { setDirty(false); setSection(item.id); } }}
                      className={`flex w-full cursor-pointer items-center gap-3 rounded-lg border-0 px-3 py-2 text-left text-sm transition ${section === item.id ? 'bg-white/[0.08] text-white' : 'bg-transparent text-subtle-light hover:bg-white/[0.05] hover:text-white'}`}>
                      <item.icon className="h-4 w-4 shrink-0 text-subtle" />{item.name}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            {filtered.length === 0 && <p className="px-2 text-sm text-subtle-dim">No matching settings.</p>}
          </div>
        </nav>
      )}

      <main className={`my-2 mr-2 flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-surface-canvas`}>
        <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto px-8 pb-10 pt-12">
          <div className="mx-auto w-full max-w-3xl">
            {skillChecksBusy && <p role="status" className="mb-4 text-sm text-brand-lightest">Updating the execution environment. Settings will be available when this finishes.</p>}
            {processing && <p className="mb-4 text-sm text-amber-300" role="status">A task is running. You can browse settings; changes are available when it finishes.</p>}
            {error && <InlineError title="Couldn’t load settings" message={error} onRetry={onReload} retryLabel="Retry loading settings" />}
            {section === 'appearance' && <AppearanceSettings />}
            {!snapshot && !error && section !== 'appearance' && <SkeletonList rows={4} rowClassName="h-20" label="Loading settings" />}
            {snapshot && section !== 'appearance' && (section === 'providers' ? <>
              <LocalAgentsPanel snapshot={snapshot} disabled={processing || saving || dirty} onConnect={onSaved} />
              <ProviderSettings ref={providers} snapshot={snapshot} disabled={processing || saving} onDirty={setDirty} onSaved={onSaved} />
            </> : section === 'plugins' || section === 'connectors' ? <IntegrationSettings key={section} section={section} disabled={processing} onDirty={setDirty} />
              : section === 'virtual-machines' ? <VmSettings snapshot={snapshot} disabled={processing} onSaved={onSaved} onDirty={setDirty} onBusy={setSkillChecksBusy} />
              : section === 'skills' ? <SkillsSettings disabled={processing} onCheckingChange={setSkillChecksBusy} />
              : <>
                  <PreferenceSettings key={section} section={section} snapshot={snapshot} disabled={processing} onSaved={onSaved} onDirty={setDirty} />
                  {section === 'desktopControl' && <DesktopControlSettingsPanel />}
                </>)}
          </div>
        </div>
        {(saveError || showSaveBar) && (
          <div className="flex items-center justify-end gap-3 border-t border-white/[0.06] px-8 py-3">
            {saveError && <p role="alert" className="mr-auto text-sm text-rose-300">{saveError}</p>}
            {showSaveBar && <Button variant="primary" disabled={saving || processing || !snapshot} onClick={() => void saveAll()}>{saving ? 'Saving providers…' : 'Save all & close'}</Button>}
          </div>
        )}
      </main>
    </div>
  );
}
