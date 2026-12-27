import { LocalAgentsPanel } from './LocalAgentsPanel.js';
import { PrivacySettings } from './PrivacySettings.js';
import { CodeIndexSettings } from './CodeIndexSettings.js';
import { Button } from '@lablnet/ui';
import { Accessibility, ArrowLeft, MousePointer2, Cpu, Plug, Blocks, Settings2, Sparkles, ShieldCheck, Globe, Monitor, Server, HardDrive, Paintbrush, Search, History, AudioLines, Smile, TrendingUp } from 'lucide-react';
import type { SettingsSnapshot } from '@flexcrew/core/services/settings/types.js';
import { ProviderSettings } from './ProviderSettings.js';
import { IntegrationSettings } from './IntegrationSettings.js';
import { PreferenceSettings } from './PreferenceSettings.js';
import { SkillsSettings } from './SkillsSettings.js';
import { DesktopControlSettingsPanel } from './DesktopControlSettingsPanel.js';
import { FlexPilotNotesPanel } from './FlexPilotNotesPanel.js';
import { FlexPilotMemoryPanel } from './FlexPilotMemoryPanel.js';
import { FlexPilotFlaggedPanel } from './FlexPilotFlaggedPanel.js';
import { FlexPilotMcpPanel } from './FlexPilotMcpPanel.js';
import { BrowserSettingsPanel } from './BrowserSettingsPanel.js';
import { VmSettings } from './VmSettings.js';
import { AppearanceSettings } from './AppearanceSettings.js';
import { AccessibilitySettings } from './AccessibilitySettings.js';
import { ChatHistorySettings } from './ChatHistorySettings.js';
import { VoiceSettings } from './VoiceSettings.js';
import { CrewSettings } from './CrewSettings.js';
import { MarketDataSettings } from './MarketDataSettings.js';
import { RemoteMachinesSettings } from './RemoteMachinesSettings.js';
import { ConfirmDialog, InlineError, SkeletonList } from '@flexcrew/ui';
import { useSettingsPage } from '../../hooks/useSettingsPage.js';
import { filterNavGroups } from '../../lib/settingsNav.js';
import type { ChatHistoryOptions } from '../../hooks/useChatHistory.js';

const groups = [
  { title: 'Personal', items: [
    { id: 'general', name: 'General', icon: Settings2 },
    { id: 'privacy', name: 'Privacy', icon: ShieldCheck },
    { id: 'appearance', name: 'Appearance', icon: Paintbrush },
    { id: 'accessibility', name: 'Accessibility', icon: Accessibility },
    { id: 'voice', name: 'Voice', icon: AudioLines },
    { id: 'crew', name: 'Desktop Crew', icon: Smile },
    { id: 'history', name: 'Chat history', icon: History },
  ] },
  { title: 'Models', items: [
    { id: 'providers', name: 'Models & providers', icon: Cpu },
    { id: 'agent', name: 'Agent & generation', icon: Sparkles },
  ] },
  { title: 'Workspace', items: [
    { id: 'code-index', name: 'Code indexing', icon: Search },
    { id: 'permissions', name: 'Permissions & workspace', icon: ShieldCheck },
    { id: 'desktopControl', name: 'Desktop control', icon: Monitor },
    { id: 'flexPilot', name: 'Flex Pilot', icon: MousePointer2 },
    { id: 'network', name: 'Browser & network', icon: Globe },
    { id: 'markets', name: 'Market data', icon: TrendingUp },
  ] },
  { title: 'Extensions', items: [
    { id: 'plugins', name: 'Plugins', icon: Blocks },
    { id: 'skills', name: 'Skills', icon: Sparkles },
    { id: 'connectors', name: 'Connectors', icon: Plug },
    { id: 'remote-machines', name: 'Remote machines', icon: HardDrive },
    { id: 'virtual-machines', name: 'Virtual machines', icon: Server },
  ] },
] as const;

/** Flat list of sections (for the command palette). */
export const settingsSections = groups.flatMap(g => g.items.map(i => ({ id: i.id, name: i.name })));

/** Sections that don't need the settings snapshot, so they render immediately. */
const SNAPSHOT_FREE_SECTIONS: ReadonlySet<string> = new Set(['appearance', 'accessibility', 'history', 'remote-machines']);

export type SectionId = typeof groups[number]['items'][number]['id'];

interface SettingsPageProps {
  initialSection?: SectionId;
  /** Data and actions for the Chat history section. */
  chatHistory: ChatHistoryOptions; snapshot: SettingsSnapshot | null; error: string; processing: boolean;
  onClose: () => void; onSaved: (snapshot: SettingsSnapshot) => void; onReload: () => void;
}

/**
 * Full-window settings screen (replaces the old modal). Left rail groups the sections;
 * the right column scrolls the active section. Esc or the back arrow returns to the app.
 */
export function SettingsPage({ initialSection, chatHistory, snapshot, error, processing, onClose, onSaved, onReload }: SettingsPageProps) {
  const { section, selectSection, search, setSearch, dirty, setDirty, saving, skillChecksBusy, setSkillChecksBusy, saveError, providers, scroller, leave, saveAll, discardPromptOpen, confirmDiscard, cancelDiscard } =
    useSettingsPage<SectionId>(initialSection, 'general', onClose);
  const filtered = filterNavGroups(groups, search);
  const showSaveBar = section === 'providers' && !snapshot?.preferences.privateMode;

  return (
    <div className="flex h-full min-h-0 bg-surface-sidebar" role="region" aria-label="Settings">
      {(
        <nav aria-label="Settings sections" className="flex w-[clamp(13.5rem,30vw,18rem)] shrink-0 flex-col overflow-y-auto px-[clamp(0.5rem,1.6vw,1rem)] pb-4 pt-10">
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
                      onClick={() => selectSection(item.id)}
                      className={`flex w-full cursor-pointer items-center gap-3 rounded-lg border-0 px-3 py-2 text-left text-sm transition ${section === item.id ? 'bg-white/[0.08] text-white' : 'bg-transparent text-subtle-light hover:bg-white/[0.05] hover:text-white'}`}>
                      <item.icon className="h-4 w-4 shrink-0 text-subtle" /><span title={item.name} className="min-w-0 truncate">{item.name}</span>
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
        <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto px-[clamp(1rem,3.5vw,2rem)] pb-10 pt-[clamp(1.5rem,8vh,3rem)]">
          <div className="mx-auto w-full max-w-3xl">
            {skillChecksBusy && <p role="status" className="mb-4 text-sm text-brand-lightest">Updating the execution environment. Settings will be available when this finishes.</p>}
            {processing && <p className="mb-4 text-sm text-amber-300" role="status">A task is running. You can browse settings; changes are available when it finishes.</p>}
            {error && <InlineError title="Couldn’t load settings" message={error} onRetry={onReload} retryLabel="Retry loading settings" />}
            {section === 'appearance' && <AppearanceSettings />}
            {section === 'accessibility' && <AccessibilitySettings />}
            {section === 'history' && <ChatHistorySettings {...chatHistory} />}
            {section === 'remote-machines' && <RemoteMachinesSettings onClose={leave} />}
            {!snapshot && !error && !SNAPSHOT_FREE_SECTIONS.has(section) && <SkeletonList rows={4} rowClassName="h-20" label="Loading settings" />}
            {snapshot && !SNAPSHOT_FREE_SECTIONS.has(section) && (section === 'providers' ? <>
              {snapshot.preferences.privateMode ? <p className="text-sm text-subtle">Private mode uses the verified local model selected in Privacy. Turn private mode off before editing providers or connecting cloud CLI agents.</p> : <>
                <LocalAgentsPanel snapshot={snapshot} disabled={processing || saving || dirty} onConnect={onSaved} />
                <ProviderSettings ref={providers} snapshot={snapshot} disabled={processing || saving} onDirty={setDirty} onSaved={onSaved} />
              </>}
            </> : section === 'plugins' || section === 'connectors' ? <IntegrationSettings key={section} section={section} disabled={processing} onDirty={setDirty} />
              : section === 'virtual-machines' ? <VmSettings snapshot={snapshot} disabled={processing} onSaved={onSaved} onDirty={setDirty} onBusy={setSkillChecksBusy} />
              : section === 'voice' ? <VoiceSettings snapshot={snapshot} disabled={processing} onSaved={onSaved} onDirty={setDirty} />
              : section === 'privacy' ? <PrivacySettings snapshot={snapshot} disabled={processing} onSaved={onSaved} onDirty={setDirty} />
              : section === 'crew' ? <CrewSettings snapshot={snapshot} disabled={processing} onSaved={onSaved} onDirty={setDirty} />
              : section === 'markets' ? <MarketDataSettings snapshot={snapshot} disabled={processing} onSaved={onSaved} onDirty={setDirty} />
              : section === 'code-index' ? <CodeIndexSettings snapshot={snapshot} disabled={processing} onSaved={onSaved} onDirty={setDirty} />
              : section === 'skills' ? <SkillsSettings disabled={processing} onCheckingChange={setSkillChecksBusy} />
              : <>
                  <PreferenceSettings key={section} section={section} snapshot={snapshot} disabled={processing} onSaved={onSaved} onDirty={setDirty} />
                  {section === 'desktopControl' && <DesktopControlSettingsPanel />}
                  {section === 'flexPilot' && <><FlexPilotMcpPanel /><FlexPilotNotesPanel /><FlexPilotMemoryPanel /><FlexPilotFlaggedPanel /></>}
                  {section === 'network' && <BrowserSettingsPanel />}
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
      <ConfirmDialog
        open={discardPromptOpen}
        title="Discard unsaved changes?"
        description="You have edits that haven’t been saved. If you continue, they will be lost."
        confirmLabel="Discard changes"
        destructive
        onConfirm={confirmDiscard}
        onCancel={cancelDiscard}
      />
    </div>
  );
}
