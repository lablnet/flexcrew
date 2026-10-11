import { Database, FolderCog, X } from 'lucide-react';
import { Button } from '@lablnet/ui';
import { useCodeIndex } from '../../hooks/useCodeIndex.js';
import { dispatchAppCommand } from '../../lib/appCommands.js';
import { SettingsSwitch } from '../settings/ModelList.js';
import { PaneHeader, PaneIcon } from './PaneFrame.js';

/** Project maintenance belongs beside its Code chat; Settings holds the global preference. */
export function ProjectPane({ sessionName, visible, onClose }: { sessionName: string | undefined; visible: boolean; onClose: () => void }) {
  const { status, busy, error, toggle, rebuild, remove } = useCodeIndex(sessionName, visible);
  return <section aria-label="Project" data-docked="true" className="flex h-full min-h-0 flex-col bg-surface-sidebar text-white">
    <PaneHeader>
      <PaneIcon><FolderCog size={17} /></PaneIcon>
      <h2 className="m-0 min-w-0 flex-1 truncate text-sm font-semibold">Project</h2>
      <button type="button" onClick={onClose} aria-label="Close project pane" title="Close this pane" className="grid size-8 cursor-pointer place-items-center rounded-lg text-subtle hover:bg-white/[0.08] hover:text-white"><X size={17} /></button>
    </PaneHeader>
    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
      {!sessionName && <p className="text-sm text-subtle">Open a Code chat in a project to manage its index.</p>}
      {sessionName && !status && !error && <p role="status" className="text-sm text-subtle">Loading project index…</p>}
      {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
      {status && <>
        <p title={status.root} className="min-w-0 truncate text-xs text-subtle">{status.root}</p>
        <div className="space-y-4 rounded-xl border border-white/10 p-4">
          <div className="flex items-center gap-2"><Database size={16} className="text-brand-lighter" /><h3 className="m-0 text-sm font-semibold">Code index</h3></div>
          {status.globalEnabled === false && <div className="space-y-2"><p className="text-xs text-subtle">Code indexing is turned off in Settings.</p><Button onClick={() => dispatchAppCommand({ type: 'open-settings', section: 'code-index' })}>Open indexing settings</Button></div>}
          <div className="flex items-center justify-between gap-3"><p className="m-0 text-xs text-subtle">Use indexing for this project</p><SettingsSwitch label="Use indexing for this project" checked={!!status.projectEnabled} disabled={busy || status.globalEnabled === false || status.state === 'unsupported'} onChange={toggle} /></div>
          <p role="status" className="m-0 text-xs text-subtle">{status.state} · {status.files} files · {status.symbols} symbols</p>
          {status.state === 'indexing' && <progress aria-label="Indexing progress" value={status.processed} max={status.total || 1} className="w-full" />}
          {status.error && <p role="alert" className="text-xs text-rose-300">{status.error}</p>}
          {status.state === 'unsupported' && <p className="text-xs text-subtle">Remote projects use ordinary search.</p>}
          {status.skipped > 0 && <p className="text-xs text-subtle">{status.skipped} files were skipped. Ordinary search remains available.</p>}
          {status.failed > 0 && <p className="text-xs text-subtle">{status.failed} files could not be parsed and have no symbols. Ordinary search still finds them.</p>}
          <div className="flex flex-wrap gap-2"><Button disabled={busy || !status.enabled || status.state === 'indexing'} onClick={() => void rebuild()}>Rebuild index</Button><Button disabled={busy || status.state === 'unsupported'} onClick={() => void remove()}>Delete project index</Button></div>
          <p className="m-0 text-xs text-subtle">Deleting the index pauses indexing for this project. Other projects are unaffected.</p>
        </div>
      </>}
    </div>
  </section>;
}
