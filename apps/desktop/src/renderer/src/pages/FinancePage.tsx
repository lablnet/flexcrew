import { useRef } from 'react';
import { FinanceWorkspaceHeader } from '../components/finance/FinanceWorkspaceHeader.js';
import { useSideChatBusy } from '../components/sideChat/SideChatLauncher.js';
import { FinanceImportDialog } from '../components/finance/FinanceImportDialog.js';
import { useFinanceWorkspace } from '../hooks/useFinanceWorkspace.js';
import { useFinanceProposals } from '../hooks/useFinanceProposals.js';
import { useFinancePageState } from '../hooks/useFinancePageState.js';
import { FinanceDeleteDialog } from '../components/finance/FinanceDeleteDialog.js';
import { AskFinance, type AskFinanceProps } from '../components/finance/AskFinance.js';
import { FinanceWorkspaceRail } from '../components/finance/FinanceWorkspaceRail.js';
import { FinanceContextPanel } from '../components/finance/FinanceContextPanel.js';

interface FinancePageProps extends Omit<AskFinanceProps, 'workspaceId' | 'workspaceName' | 'revision' | 'dirty' | 'financeProposals'> {
  active: boolean;
}

/**
 * Finance is a conversation workspace; charts and editable plans are supporting evidence.
 * Composition root only: state lives in useFinanceWorkspace, useFinancePageState and useFinanceProposals.
 */
export function FinancePage(props: FinancePageProps) {
  const store = useFinanceWorkspace(props.active, props.sessionName);
  const sideBusy = useSideChatBusy();
  const page = useFinancePageState(store, { active: props.active, messages: props.messages, processing: props.processing, sideBusy });
  const proposals = useFinanceProposals(store, { disabled: page.locked, onApplied: page.showProposal });
  const importButton = useRef<HTMLButtonElement>(null);
  const { workspace, dirty, busy, deletion } = store;

  return (
    <main aria-label="Finance workspace" className="flex h-full min-h-0 min-w-0 flex-col text-zinc-100 relative overflow-hidden">
      <FinanceWorkspaceHeader
        active={props.active}
        store={store}
        locked={page.locked}
        importing={page.importing}
        importOpen={!!page.preview}
        importButton={importButton}
        workspaceRailOpen={page.workspaceRailOpen}
        contextOpen={page.contextOpen}
        onToggleWorkspaceRail={page.toggleWorkspaceRail}
        onToggleContext={page.toggleContext}
        onImport={() => void page.pickImport()}
        onShowWorkspace={() => page.showTab('workspace')}
        onDelete={store.requestDelete}
      />

      {(store.error || dirty || busy) && <div role={store.error ? 'alert' : 'status'} className={`shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-2 text-xs ${store.error ? 'text-amber-300 bg-amber-400/5' : 'text-zinc-400 bg-white/[0.02]'}`}>
        <span>{store.error || (busy ? 'Loading workspace…' : 'Unsaved changes. Save or discard this draft before switching workspaces, importing, or asking the agent.')}</span>
        {dirty && <button type="button" disabled={page.locked} onClick={() => void store.discard()} className="text-indigo-300 hover:text-indigo-200 disabled:opacity-50">Discard draft</button>}
      </div>}
      {!dirty && !busy && workspace && <span role="status" className="sr-only">Saved revision {workspace.revision}. Imports, budgets, and scenarios are retained after restarting.</span>}

      <div className="relative flex flex-1 min-h-0 min-w-0">
        {page.workspaceRailOpen && (
          <FinanceWorkspaceRail
            catalog={store.catalog}
            workspace={workspace}
            dirty={dirty}
            disabled={page.locked || !!page.preview}
            onSelect={(id) => void store.select(id)}
            onImport={() => void page.pickImport()}
            onClose={page.closeWorkspaceRail}
            className="flex w-56 shrink-0 flex-col border-r border-white/[0.06] bg-surface-sidebar"
          />
        )}
        <AskFinance
          key={props.sessionName}
          {...props}
          workspaceId={workspace?.id}
          workspaceName={workspace?.name}
          revision={workspace?.revision}
          dirty={dirty || !!page.preview}
          busy={busy || page.importing || sideBusy}
          messages={props.agentReady ? props.messages : []}
          streamText={props.agentReady ? props.streamText : ''}
          financeProposals={proposals}
          onExploreSample={page.exploreSample}
          onImport={() => void page.pickImport()}
          onNewChat={page.newChat}
          onShowEvidence={() => page.showTab('workspace')}
        />
        <FinanceContextPanel key={workspace?.id ?? workspace?.source ?? 'empty'} workspace={workspace} tab={page.tab} month={page.selectedMonth} disabled={page.locked} dirty={dirty} followAgent={page.followAgent} sourceRows={page.evidence?.sourceRows ?? []} onTab={page.setTab} onMonth={page.setMonth} onFollowAgent={page.toggleFollowAgent} edits={store.edits} onClose={page.closeContext} onDiscard={() => void store.discard()} className={`${page.contextOpen ? 'flex' : 'hidden'} absolute inset-y-0 right-0 z-30 w-[min(100%,420px)] shrink-0 flex-col border-l border-white/[0.06] bg-surface-sidebar shadow-2xl xl:static xl:z-auto xl:w-[420px] xl:shadow-none`} />
      </div>

      {deletion.open && workspace?.id && (
        <FinanceDeleteDialog
          name={workspace.name}
          recordCount={workspace.data.records.length}
          deleting={deletion.deleting}
          error={deletion.error}
          onCancel={store.cancelDelete}
          onConfirm={() => void store.confirmDelete()}
        />
      )}

      {page.preview && (
        <FinanceImportDialog
          preview={page.preview}
          importButton={importButton}
          onClose={page.closeImport}
          onImport={page.finishImport}
        />
      )}
    </main>
  );
}
