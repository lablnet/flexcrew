import type { SettingsSnapshot } from '@flexcrew/core/services/settings/types.js';
import { Button } from '@lablnet/ui';
import { ShieldCheck } from 'lucide-react';
import { usePrivacySettings } from '../../hooks/usePrivacySettings.js';
import { SettingsSwitch } from './ModelList.js';
import { settingsInputClass } from './ProviderSettings.js';

export function PrivacySettings({ snapshot, disabled, onSaved, onDirty }: {
  snapshot: SettingsSnapshot; disabled?: boolean; onSaved(next: SettingsSnapshot): void; onDirty(dirty: boolean): void;
}) {
  const state = usePrivacySettings({ snapshot, onSaved, onDirty });
  return <div className="space-y-6">
    <div className="flex items-start gap-4"><ShieldCheck className="h-7 w-7 shrink-0 text-brand-lightest" /><div className="min-w-0"><h2 className="text-xl font-semibold text-white">Privacy</h2><p className="mt-2 text-sm text-subtle">Use a model on this computer and choose which tools can access the internet.</p></div></div>
    {state.status && <p role="status" className="text-sm text-brand-lightest">{state.status}</p>}
    {state.blockedSitesLabel && <div className="rounded-xl border border-white/10 p-4"><h3 className="text-sm font-medium text-white">Recently blocked browser domains</h3><p className="mt-2 break-words text-xs text-subtle">{state.blockedSitesLabel}</p><p className="mt-2 text-xs text-subtle">Add a domain to the allowed websites only if you want it to receive browser requests.</p></div>}
    <fieldset disabled={state.busy || disabled} className="space-y-5 rounded-2xl border border-white/10 bg-white/[0.02] p-5">
      <div className="flex items-center justify-between gap-5"><div className="min-w-0"><h3 className="text-sm font-medium text-white">Private mode</h3><p className="mt-1 text-xs text-subtle">Cloud models are unavailable. Browser and shell internet start blocked.</p></div><SettingsSwitch label="Private mode" checked={state.draft.privateMode} disabled={state.busy || disabled || (!state.draft.privateMode && !state.canEnable)} onChange={state.setEnabled} /></div>
      <div className="space-y-2"><label htmlFor="privacy-model" className="text-sm font-medium text-white">Local model</label><select id="privacy-model" className={settingsInputClass} value={state.selectedModel} onChange={event => state.selectModel(event.target.value)}><option value="">Choose a configured local model</option>{state.choices.map(choice => <option key={choice.id} value={choice.id}>{choice.label}</option>)}</select>
        <p className="text-xs text-subtle">Save a local Ollama or OpenAI-compatible provider first. The server must be running with the selected model available. Cloud CLI agents do not qualify. A local address can still forward to a cloud service (for example a proxy such as LiteLLM), and FlexCrew cannot see that: only point it at a server that runs the model itself.</p>
        <p role="status" className="text-xs text-subtle">{state.checking ? 'Checking the local model…' : state.readiness?.message || 'Configure and install a local model in Models & providers before enabling private mode.'}</p>
        <Button variant="secondary" disabled={state.checking || !state.selectedModel} onClick={state.retry}>Check again</Button>
      </div>
      <div className="space-y-2"><label htmlFor="privacy-browser" className="text-sm font-medium text-white">Built-in browser internet</label><select id="privacy-browser" className={settingsInputClass} value={state.draft.privateBrowserAccess} onChange={event => state.update('privateBrowserAccess', event.target.value as 'blocked' | 'sites' | 'all')}><option value="blocked">Block internet</option><option value="sites">Allow specific websites</option><option value="all">Allow all websites</option></select></div>
      {state.draft.privateBrowserAccess === 'sites' && <div className="space-y-2"><label htmlFor="privacy-sites" className="text-sm font-medium text-white">Allowed websites</label><textarea id="privacy-sites" rows={4} className={settingsInputClass} value={state.draft.privateBrowserSites.join('\n')} onChange={event => state.setSites(event.target.value)} placeholder={'example.com\n*.example.com\nlocalhost:5173'} /><p className="text-xs text-subtle">One domain per line, optionally with a port. Add *.example.com separately for subdomains. Login providers and asset domains need their own entries. Local development websites also need an entry.</p></div>}
      <div className="flex items-center justify-between gap-5"><div className="min-w-0"><h3 className="text-sm font-medium text-white">Allow shell internet</h3><p className="mt-1 text-xs text-subtle">Commands and their child processes can contact any server when enabled. This can transmit files and data.</p></div><SettingsSwitch label="Allow shell internet" checked={state.draft.privateShellInternet} onChange={value => state.update('privateShellInternet', value)} /></div>
      <div className="flex items-center justify-between gap-5"><div className="min-w-0"><h3 className="text-sm font-medium text-white">Allow web tools</h3><p className="mt-1 text-xs text-subtle">Lets web search and page reading reach the internet. Your search text and page addresses are sent to those sites.</p></div><SettingsSwitch label="Allow web tools" checked={state.draft.privateWebTools} onChange={value => state.update('privateWebTools', value)} /></div>
      <p className="text-xs leading-relaxed text-subtle">Browser, shell and web tool exceptions do not enable cloud models or connected apps. External browser automation, opening files in external apps, computer use, executable plugins, remote sessions and MCP connectors are unavailable. Unsupported execution routes are blocked. Browser proxy profiles are replaced by the private-mode website filter.</p>
      <p className="text-xs leading-relaxed text-subtle">Your local model server is trusted to perform inference locally; FlexCrew cannot control that separately running program. Private mode does not change saved chat history.</p>
    </fieldset>
    <p className="text-sm text-subtle">Saving privacy changes restarts FlexCrew to close existing connections and processes. Finish running work first.</p>
    <div className="flex flex-wrap items-center justify-end gap-3"><Button variant="primary" disabled={disabled || state.busy || !state.changed || state.saveBlocked} onClick={() => void state.save()}>{state.busy ? 'Saving…' : 'Save & restart'}</Button></div>
    {state.error && <p role="alert" className="text-sm text-rose-300">{state.error}</p>}
  </div>;
}
