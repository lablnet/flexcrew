import { Button } from '@lablnet/ui';
import { Server, Plus, Copy, Trash2, Save, CheckCircle2 } from 'lucide-react';
import type { SettingsSnapshot } from '@flexcrew/core/services/settings/types.js';
import { useVmEnvironments } from '../../hooks/useVmEnvironments.js';
import { useVmStatus } from '../../hooks/useVmStatus.js';
import { VmEnvironmentEditor } from './VmEnvironmentEditor.js';
import { NativeRuntimePanel } from './NativeRuntimePanel.js';
import { useNativeRuntime } from '../../hooks/useNativeRuntime.js';

/** Dedicated VM management page with saved environments and provider-specific editing. */
export function VmSettings({ snapshot, disabled = false, onSaved, onDirty, onBusy }: {
  snapshot: SettingsSnapshot; disabled?: boolean; onSaved: (snapshot: SettingsSnapshot) => void;
  onDirty: (dirty: boolean) => void; onBusy: (busy: boolean) => void;
}) {
  const model = useVmEnvironments(snapshot, onSaved, onDirty, onBusy);
  const runtime = useNativeRuntime(onBusy);
  const locked = disabled || model.busy || runtime.busy;
  const status = useVmStatus({ ready: false, message: 'Checking the active environment…' });
  return <div className="space-y-6">
    <header className="flex items-start gap-4"><div className="rounded-2xl bg-indigo-500/10 p-3 ring-1 ring-indigo-500/20"><Server className="h-6 w-6 text-indigo-300" /></div><div><h2 className="text-xl font-semibold text-white">Virtual machines</h2><p className="mt-2 text-sm text-muted-foreground">Create saved environments for different tools and workflows. Choose which one FlexCrew uses for VM operations.</p></div></header>
    <section aria-label="Active environment status" className="rounded-xl border border-white/10 bg-white/[0.02] p-4"><div className="flex items-center gap-2"><span className={`h-2 w-2 rounded-full ${status.ready ? 'bg-emerald-400' : 'bg-rose-400'}`} /><p className="text-sm font-medium text-white">Active environment · {status.label}</p></div><p className="mt-2 text-xs leading-relaxed text-muted-foreground">{status.message}</p></section>
    {model.usesNative && <NativeRuntimePanel runtime={runtime} disabled={locked || model.dirty || model.selectedId !== model.activeId} />}
    <div className="grid gap-5 lg:grid-cols-[190px_minmax(0,1fr)]">
      <aside className="space-y-3" aria-label="Saved VM environments">
        <div className="flex items-center justify-between"><h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Environments</h3><span className="text-xs text-muted-foreground">{model.environments.length}</span></div>
        <Button variant="outline" className="w-full" disabled={locked || !model.canCreate} onClick={model.create}><Plus className="mr-2 h-4 w-4" />New environment</Button>
        <div className="space-y-2">{model.environments.map(item => <button type="button" key={item.id} aria-pressed={model.selectedId === item.id} disabled={locked} onClick={() => model.select(item.id)} className={`w-full rounded-xl border p-3 text-left ${model.selectedId === item.id ? 'border-indigo-400/40 bg-indigo-500/10' : 'border-white/10 hover:bg-white/5'}`}><span className="block break-words text-sm font-medium text-white">{item.name}</span><span className="mt-1 block text-xs text-muted-foreground">{item.providerLabel}</span>{item.active && <span className="mt-2 inline-flex items-center gap-1 text-xs text-indigo-300"><CheckCircle2 className="h-3 w-3" />Active</span>}</button>)}</div>
      </aside>
      <div className="min-w-0 rounded-2xl border border-white/10 bg-white/[0.02] p-5">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><h3 className="text-sm font-semibold text-white">Configure environment</h3><div className="flex gap-2"><Button variant="outline" disabled={locked || !model.canCreate} onClick={model.duplicate}><Copy className="mr-1 h-3.5 w-3.5" />Duplicate</Button><Button variant="outline" disabled={locked || !model.canRemove} onClick={model.remove} title="Switch to another environment before deleting the active one"><Trash2 className="mr-1 h-3.5 w-3.5" />Delete</Button></div></div>
        <VmEnvironmentEditor model={model} disabled={locked} />
        <div className="mt-6 flex flex-wrap justify-end gap-2 border-t border-white/10 pt-5"><Button variant="outline" disabled={locked || !model.dirty} onClick={model.reset}>Discard changes</Button><Button variant="outline" disabled={locked || !model.dirty} onClick={() => void model.save()}><Save className="mr-2 h-4 w-4" />Save changes</Button><Button variant="primary" disabled={locked || (!model.dirty && model.selectedId === model.activeId)} onClick={() => void model.activate()}>{model.busy ? 'Saving…' : 'Save & use environment'}</Button></div>
      </div>
    </div>
    {model.error && <p role="alert" className="text-sm text-rose-300">{model.error}</p>}{model.notice && <p role="status" className="text-sm text-emerald-300">{model.notice}</p>}
    <p className="text-xs leading-relaxed text-muted-foreground">Saved environments configure existing runtimes. They do not provision a VM or grant additional folder access. Docker and Lima support general commands; skill scripts still require a verified native VM.</p>
  </div>;
}
