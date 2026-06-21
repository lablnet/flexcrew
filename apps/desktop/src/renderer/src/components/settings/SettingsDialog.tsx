import { LocalAgentsPanel } from './LocalAgentsPanel.js';
import { useRef, useState } from 'react';
import { Dialog, DialogContent, DialogTitle, DialogDescription, Button } from '@lablnet/ui';
import { Cpu, Plug, Blocks, Settings2, Sparkles, ShieldCheck, Globe, Monitor, Server } from 'lucide-react';
import type { SettingsSnapshot } from '@flexcrew/core/services/settings/types.js';
import { ProviderSettings, settingsInputClass, type ProviderSettingsHandle } from './ProviderSettings.js';
import { IntegrationSettings } from './IntegrationSettings.js';
import { PreferenceSettings } from './PreferenceSettings.js';
import { SkillsSettings } from './SkillsSettings.js';
import { DesktopControlSettingsPanel } from './DesktopControlSettingsPanel.js';
import { VmSettings } from './VmSettings.js';

const sections = [
  { id: 'general', name: 'General', icon: Settings2 },
  { id: 'providers', name: 'Models & providers', icon: Cpu },
  { id: 'agent', name: 'Agent & generation', icon: Sparkles },
  { id: 'permissions', name: 'Permissions & workspace', icon: ShieldCheck },
  { id: 'desktopControl', name: 'Desktop control', icon: Monitor },
  { id: 'network', name: 'Browser & network', icon: Globe },
  { id: 'plugins', name: 'Plugins', icon: Blocks },
  { id: 'skills', name: 'Skills', icon: Sparkles },
  { id: 'connectors', name: 'Connectors', icon: Plug },
  { id: 'virtual-machines', name: 'Virtual machines', icon: Server },
] as const;

export function SettingsDialog({ open, onboarding, snapshot, error, processing, onClose, onSaved, onReload }: {
  open: boolean; onboarding: boolean; snapshot: SettingsSnapshot | null; error: string; processing: boolean;
  onClose: () => void; onSaved: (snapshot: SettingsSnapshot) => void; onReload: () => void;
}) {
  const [section, setSection] = useState<typeof sections[number]['id']>('providers');
  const [search, setSearch] = useState('');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [skillChecksBusy, setSkillChecksBusy] = useState(false);
  const providers = useRef<ProviderSettingsHandle>(null);
  const [saveError, setSaveError] = useState('');
  const saveAll = async () => {
    setSaving(true); setSaveError('');
    try {
      if (await providers.current?.saveAll()) onClose();
      else setSaveError('Save at least one provider with an enabled model to finish. Check the highlighted provider for any errors.');
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Could not save providers. Your drafts are still available.');
    } finally { setSaving(false); }
  };
  const discard = () => !dirty || window.confirm('Discard unsaved settings changes?');
  return <Dialog open={open} onOpenChange={value => { if (!value && !saving && !skillChecksBusy && discard()) onClose(); }}>
    <DialogContent className="!max-w-5xl w-[94vw] h-[85vh] !p-0 overflow-hidden flex flex-col gap-0 bg-surface-elevated border-white/10">
      <div className="px-6 py-5 border-b border-white/10 bg-gradient-to-r from-indigo-500/[0.08] to-transparent"><DialogTitle>{onboarding ? 'Let’s set up FlexCrew' : 'Settings'}</DialogTitle><DialogDescription>{onboarding ? 'Choose an installed agent, connect an API provider, or use Ollama.' : 'Your workspace, your models, your preferences.'}</DialogDescription></div>
      <div className="flex flex-1 min-h-0 flex-col sm:flex-row">
        {!onboarding && <nav aria-label="Settings sections" className="sm:w-56 shrink-0 min-h-0 overflow-y-auto border-b sm:border-b-0 sm:border-r border-white/10 bg-surface-sidebar p-3 space-y-2">
          <input aria-label="Search settings" className={settingsInputClass} value={search} onChange={e => setSearch(e.target.value)} placeholder="Search settings" />
          <div className="flex sm:flex-col gap-1 overflow-x-auto">{sections.filter(s => s.name.toLowerCase().includes(search.toLowerCase())).map(s => <button type="button" key={s.id} disabled={skillChecksBusy} aria-current={section === s.id ? 'page' : undefined} onClick={() => { if (discard()) { setDirty(false); setSection(s.id); } }} className={`flex items-center gap-2 shrink-0 rounded-lg px-3 py-2.5 text-sm text-left ${section === s.id ? 'bg-indigo-500/15 text-indigo-200' : 'text-muted-foreground hover:bg-white/5'}`}><s.icon className="h-4 w-4" />{s.name}</button>)}</div>
        </nav>}
        <main className="flex-1 min-w-0 overflow-y-auto p-6 sm:p-8">
          {skillChecksBusy && <p role="status" className="mb-4 text-sm text-indigo-200">Updating the execution environment. Settings will be available when this finishes.</p>}
          {processing && <p className="mb-4 text-sm text-amber-300" role="status">A task is running. You can browse settings; changes are available when it finishes.</p>}
          {error && <div role="alert" className="space-y-3 text-sm text-rose-300"><p>{error}</p><Button variant="outline" onClick={onReload}>Retry loading settings</Button></div>}
          {!snapshot && !error && <p className="text-muted-foreground">Loading settings…</p>}
          {snapshot && (onboarding || section === 'providers' ? <>
              <LocalAgentsPanel snapshot={snapshot} disabled={processing || saving || dirty} onConnect={next => {
                onSaved(next);
                if (onboarding) onClose();
              }} />
              <ProviderSettings ref={providers} snapshot={snapshot} onboarding={onboarding} disabled={processing || saving} onDirty={setDirty} onSaved={onSaved} />
            </> : section === 'plugins' || section === 'connectors' ? <IntegrationSettings key={section} section={section} disabled={processing} onDirty={setDirty} />
            : section === 'virtual-machines' ? <VmSettings snapshot={snapshot} disabled={processing} onSaved={onSaved} onDirty={setDirty} onBusy={setSkillChecksBusy} />
            : section === 'skills' ? <SkillsSettings disabled={processing} onCheckingChange={setSkillChecksBusy} />
            : <>
                <PreferenceSettings key={section} section={section} snapshot={snapshot} disabled={processing} onSaved={onSaved} onDirty={setDirty} />
                {section === 'desktopControl' && <DesktopControlSettingsPanel />}
              </>)}
        </main>
      </div>
      {saveError && <p role="alert" className="px-6 pb-2 text-sm text-rose-300">{saveError}</p>}
      <div className="border-t border-white/10 px-6 py-3 flex justify-end gap-3">
        <Button variant="outline" disabled={saving || skillChecksBusy} onClick={() => { if (discard()) onClose(); }}>{onboarding ? 'Set up later' : 'Back to workspace'}</Button>
        {(onboarding || section === 'providers') && <Button variant="primary" disabled={saving || processing || !snapshot} onClick={() => void saveAll()}>{saving ? 'Saving providers…' : onboarding ? 'Save all & finish setup' : 'Save all & close'}</Button>}
      </div>
    </DialogContent>
  </Dialog>;
}
