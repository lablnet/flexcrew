import type { useVmEnvironments } from '../../hooks/useVmEnvironments.js';
import { settingsInputClass } from './ProviderSettings.js';
import { vmProviderLabels, type VmEnvironmentProfile } from '@flexcrew/core/services/settings/vmEnvironments.js';

type Model = ReturnType<typeof useVmEnvironments>;

/** Provider-specific form fields; all draft and persistence behavior belongs to the hook. */
export function VmEnvironmentEditor({ model, disabled }: { model: Model; disabled: boolean }) {
  const { selected, update } = model;
  return <fieldset disabled={disabled} className="space-y-6">
    <section className="space-y-4">
      <div><h3 className="text-base font-semibold text-white">Environment details</h3><p className="mt-1 text-xs text-muted-foreground">Give this setup a name you can recognize when switching environments.</p></div>
      <label className="block space-y-2 text-sm text-white">Name<input aria-label="Environment name" className={settingsInputClass} value={selected.name} maxLength={80} onChange={event => update('name', event.target.value)} placeholder="Python workspace" /></label>
      <label className="block space-y-2 text-sm text-white">Description<textarea aria-label="Environment description" className={settingsInputClass} rows={2} value={selected.description} maxLength={500} onChange={event => update('description', event.target.value)} placeholder="What do you use this environment for?" /></label>
      <label className="block space-y-2 text-sm text-white">Provider<select aria-label="Environment provider" className={settingsInputClass} value={selected.provider} onChange={event => update('provider', event.target.value as VmEnvironmentProfile['provider'])}><option value="native">{vmProviderLabels.native} (default)</option><option value="docker">{vmProviderLabels.docker}</option><option value="lima">{vmProviderLabels.lima}</option><option value="auto">{vmProviderLabels.auto}</option></select></label>
      {selected.provider === 'auto' && <p className="text-xs text-muted-foreground">Tries OS native, then Docker, then Lima. Other providers stay with your explicit choice.</p>}
    </section>
    {model.usesContainers && <section className="space-y-4 border-t border-white/10 pt-5">
      <h3 className="text-sm font-semibold text-white">Container runtime</h3>
      <label className="block space-y-2 text-sm text-white">Container image<input aria-label="Container image" className={settingsInputClass} value={selected.image} onChange={event => update('image', event.target.value)} placeholder="node:20-alpine" /></label>
      <p className="text-xs text-muted-foreground">Use an image with sh and your required tools. Each command gets a temporary container with the workspace mounted and networking off unless explicitly approved.</p>
      {model.usesLima && <><label className="block space-y-2 text-sm text-white">Lima instance<input aria-label="Lima instance" className={settingsInputClass} value={selected.instance} onChange={event => update('instance', event.target.value)} placeholder="flexcrew" /></label><p className="text-xs text-muted-foreground">Connect to an existing running Lima VM with Docker installed and the workspace shared at the same absolute path.</p></>}
    </section>}
    {model.usesNative && <section className="space-y-4 border-t border-white/10 pt-5">
      <h3 className="text-sm font-semibold text-white">Native VM configuration</h3>
      <p className="text-xs text-muted-foreground">Use FlexCrew’s platform default or configure a compatible custom runner. macOS uses the signed runner; Linux uses a QEMU build with KVM and 9p support; Windows uses a dedicated WSL2 distribution.</p>
      <label className="block space-y-2 text-sm text-white">macOS runner<input aria-label="macOS runner" className={settingsInputClass} value={selected.vzRunner} onChange={event => update('vzRunner', event.target.value)} placeholder="Use platform default" /></label>
      <label className="block space-y-2 text-sm text-white">Linux QEMU binary<input aria-label="Linux QEMU binary" className={settingsInputClass} value={selected.kvmRunner} onChange={event => update('kvmRunner', event.target.value)} placeholder="Use platform default" /></label>
      <label className="block space-y-2 text-sm text-white">VM image release URL<input aria-label="VM image release URL" className={settingsInputClass} value={selected.releaseUrl} onChange={event => update('releaseUrl', event.target.value)} placeholder="https://…" /></label>
      <label className="block space-y-2 text-sm text-white">Trusted Apple signing team<input aria-label="Trusted Apple signing team" className={settingsInputClass} value={selected.signingTeamId} maxLength={10} onChange={event => update('signingTeamId', event.target.value)} placeholder="Use FlexCrew’s publisher" /></label>
      <p className="text-xs text-muted-foreground">For custom runtime releases or unsigned development apps, enter the publisher’s 10-character Apple team ID. Official signed builds use FlexCrew’s own publisher by default.</p>
    </section>}
    <section className="space-y-4 border-t border-white/10 pt-5">
      <label className="block space-y-2 text-sm text-white">Environment variables<textarea aria-label="Environment variables" className={`${settingsInputClass} font-mono`} rows={5} value={selected.environmentText} onChange={event => update('environmentText', event.target.value)} placeholder={'LANG=C.UTF-8\nEXAMPLE=value'} spellCheck={false} /></label>
      <p className="text-xs text-muted-foreground">One KEY=value per line. These variables apply only to this environment’s guest commands. Stored as plain text; use non-secret values.</p>
    </section>
  </fieldset>;
}
