import { Button } from '@lablnet/ui';
import type { BrowserProxyChanges } from '@flexcrew/core/services/settings/browserProxies.js';
import { settingsInputClass } from './ProviderSettings.js';

type Profile = BrowserProxyChanges['profiles'][number];

export function BrowserProxyEditor({ proxies, onAdd, onUpdate, onRemove, onSelect }: {
  proxies: { activeId: string | null; profiles: Array<Profile & { hasPassword: boolean }> };
  onAdd: () => void; onUpdate: (id: string, patch: Partial<Profile>) => void;
  onRemove: (id: string) => void; onSelect: (id: string) => void;
}) {
  return <div className="p-5 space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h3 className="text-sm font-medium text-white">Saved proxies</h3>
      <Button onClick={onAdd}>Add proxy</Button>
    </div>
    <p className="text-xs leading-relaxed text-muted-foreground">Save as many proxies as you need and choose one to use at a time. These settings apply only to DataHub’s built-in browser. Connected Chrome uses Chrome’s own proxy settings. After saving, close and reopen the built-in browser to apply changes.</p>
    <label className="block space-y-2 text-sm text-white">Active proxy
      <select className={settingsInputClass} value={proxies.activeId ?? ''} onChange={event => onSelect(event.target.value)}>
        <option value="">No proxy</option>
        {proxies.profiles.map((profile, index) => <option key={profile.id} value={profile.id}>{profile.name || `Proxy ${index + 1}`}</option>)}
      </select>
    </label>
    {proxies.profiles.map((profile, index) => <div key={profile.id} className="min-w-0 space-y-3 rounded-xl border border-white/10 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3"><span className="min-w-0 truncate text-sm text-white" title={profile.name}>Proxy {index + 1}</span><Button onClick={() => onRemove(profile.id)}>Remove proxy</Button></div>
      <label className="block space-y-2 text-sm text-white">Name<input className={settingsInputClass} value={profile.name} placeholder="e.g. Research proxy" onChange={event => onUpdate(profile.id, { name: event.target.value })} /></label>
      <label className="block space-y-2 text-sm text-white">Proxy address<input className={settingsInputClass} value={profile.url} placeholder="http://host:8080" onChange={event => onUpdate(profile.id, { url: event.target.value })} /></label>
      <p className="text-xs text-muted-foreground">HTTP, HTTPS or SOCKS5. Enter credentials below. SOCKS5 authentication is unsupported.</p>
      <label className="block space-y-2 text-sm text-white">Username (optional)<input className={settingsInputClass} autoComplete="off" value={profile.username} onChange={event => onUpdate(profile.id, { username: event.target.value })} /></label>
      <label className="block space-y-2 text-sm text-white">Password {profile.hasPassword && <span className="text-emerald-300">· Saved securely</span>}<input type="password" autoComplete="new-password" className={settingsInputClass} value={profile.password ?? ''} placeholder="Enter a replacement password" onChange={event => onUpdate(profile.id, { password: event.target.value, removePassword: false })} /></label>
      <p className="text-xs text-muted-foreground">Changing the address or username clears the saved password. Enter it again if needed.</p>
      <label className="flex gap-2 text-xs text-muted-foreground"><input type="checkbox" checked={profile.removePassword ?? false} onChange={event => onUpdate(profile.id, { removePassword: event.target.checked, password: '' })} />Remove saved password</label>
      <label className="block space-y-2 text-sm text-white">Bypass rules (optional)<input className={settingsInputClass} value={profile.bypass} placeholder="e.g. localhost;*.internal" onChange={event => onUpdate(profile.id, { bypass: event.target.value })} /></label>
    </div>)}
  </div>;
}
