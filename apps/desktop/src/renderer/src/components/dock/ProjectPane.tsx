import { FolderCog, X } from 'lucide-react';
import { useProjectPane } from '../../hooks/useProjectPane.js';
import { IndexActions } from './project/IndexActions.js';
import { IndexHeader } from './project/IndexHeader.js';
import { IndexProblems } from './project/IndexProblems.js';
import { IndexStats } from './project/IndexStats.js';
import { ProjectIntro } from './project/ProjectIntro.js';
import { LanguageCoverage } from './project/LanguageCoverage.js';
import { SymbolSearch } from './project/SymbolSearch.js';
import { PaneHeader, PaneIcon } from './PaneFrame.js';

/** Project maintenance belongs beside its Code chat; Settings holds the global preference. */
export function ProjectPane({ sessionName, visible, onClose }: { sessionName: string | undefined; visible: boolean; onClose: () => void }) {
  const pane = useProjectPane(sessionName, visible);
  const { status, state, controls } = pane;
  return <section aria-label="Project" data-docked="true" className="flex h-full min-h-0 flex-col overflow-hidden bg-surface-sidebar text-white">
    <PaneHeader>
      <PaneIcon><FolderCog size={17} /></PaneIcon>
      <h2 className="m-0 min-w-0 flex-1 truncate text-sm font-semibold" title="Project">Project</h2>
      <button type="button" onClick={onClose} aria-label="Close project pane" title="Close this pane" className="grid size-8 cursor-pointer place-items-center rounded-lg text-subtle hover:bg-white/[0.08] hover:text-white"><X size={17} /></button>
    </PaneHeader>
    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
      {!sessionName && <p className="text-sm text-subtle">Open a Code chat in a project to manage its index.</p>}
      {sessionName && !status && !pane.error && <p role="status" className="text-sm text-subtle">Loading project index…</p>}
      {pane.error && <p role="alert" className="text-sm text-rose-300">{pane.error}</p>}
      {status && state && controls && <>
        <ProjectIntro />
        <div className="space-y-4 rounded-xl border border-white/10 p-4">
          <IndexHeader status={status} view={state} updated={pane.updated} toggleDisabled={controls.toggleDisabled} onToggle={() => void pane.toggle()} />
          <IndexStats status={status} />
          <LanguageCoverage rows={pane.coverage} />
          <IndexProblems view={pane.problems} />
          <IndexActions controls={controls} onRebuild={() => void pane.rebuild()} onDelete={() => void pane.remove()} />
        </div>
        <div className="rounded-xl border border-white/10 p-4">
          <SymbolSearch status={status} canSearch={controls.canSearch} filters={pane.search.filters} hits={pane.search.hits} searching={pane.search.searching} failed={pane.search.failed} pager={pane.search.pager} page={pane.search.page} onChange={pane.search.update} onPage={pane.search.setPage} onOpen={pane.open} />
        </div>
      </>}
    </div>
  </section>;
}
