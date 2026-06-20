import { Button } from '@lablnet/ui';
import { Download, Play, Square, FolderOpen } from 'lucide-react';
import type { useNativeRuntime } from '../../hooks/useNativeRuntime.js';

export function NativeRuntimePanel({ disabled, runtime }: { disabled: boolean; runtime: ReturnType<typeof useNativeRuntime> }) {
  return <section aria-label="Native runtime installation" className="space-y-4 rounded-xl border border-indigo-400/20 bg-indigo-500/[0.05] p-5">
    <div><h3 className="text-base font-semibold text-white">Native Linux runtime</h3><p className="mt-1 text-xs text-muted-foreground">Install the runtime once, then use it across your OS-native environments. Workspace folders are shared only for the operation that needs them.</p></div>
    {!runtime.status && <p className="text-xs text-muted-foreground">Checking installation…</p>}
    {runtime.status && !runtime.status.supported && <p className="text-sm text-amber-300">Native runtimes require an Apple Silicon Mac, or x64/ARM64 Windows or Linux.</p>}
    {runtime.status?.supported && <>
      <p className="text-sm text-white">{runtime.status.installed ? `Installed · ${runtime.status.version} · ${runtime.status.state}` : 'Not installed'}</p>
      {runtime.status.setupHint && <p className="text-xs text-muted-foreground">{runtime.status.setupHint}</p>}
      <div className="flex flex-wrap gap-2"><Button variant="primary" disabled={disabled || runtime.busy || runtime.status.canDownload === false} onClick={() => void runtime.install()}><Download className="mr-2 h-4 w-4" />{runtime.status.installed ? 'Update native runtime' : 'Install native runtime'}</Button><Button variant="outline" disabled={disabled || runtime.busy} onClick={() => void runtime.installLocal()}><FolderOpen className="mr-2 h-4 w-4" />Install local build</Button><Button variant="outline" disabled={disabled || runtime.busy || !runtime.status.installed || runtime.status.state === 'running'} onClick={() => void runtime.start()}><Play className="mr-2 h-4 w-4" />Start & verify</Button><Button variant="outline" disabled={disabled || runtime.busy || !runtime.canStop} onClick={() => void runtime.stop()}><Square className="mr-2 h-4 w-4" />Stop</Button></div>
      {runtime.status.phase && <p role="status" className="text-xs text-indigo-200">{runtime.status.phase}{runtime.percent !== undefined ? ` · ${runtime.percent}%` : ''}</p>}
      {runtime.busy && runtime.percent !== undefined && <progress className="h-2 w-full accent-indigo-400" value={runtime.percent} max={100} aria-label="Runtime download progress" />}
      <p className="text-xs text-muted-foreground">Save and activate this environment before installing. Release downloads require a verified publisher; local builds use an explicitly selected development runtime.</p>
    </>}
    {runtime.error && <p role="alert" className="text-sm text-rose-300">{runtime.error}</p>}
  </section>;
}
