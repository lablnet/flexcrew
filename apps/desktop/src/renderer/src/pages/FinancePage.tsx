import { FinanceWorkspaceHeader } from '../components/finance/FinanceWorkspaceHeader.js';
import { useSideChatBusy } from '../components/sideChat/SideChatLauncher.js';
import { FinanceImportDialog } from '../components/finance/FinanceImportDialog.js';
import { useEffect,useMemo,useRef,useState } from 'react';
import { importCashCsv,summarizeCash } from '@flexcrew/core/services/finance/analysis.js';
import type { FinanceImportPreview,FinanceProposal } from '@flexcrew/core/types/finance.js';
import { useFinanceWorkspace } from '../hooks/useFinanceWorkspace.js';
import { AskFinance,type AskFinanceProps } from '../components/finance/AskFinance.js';
import { FinanceWorkspaceRail } from '../components/finance/FinanceWorkspaceRail.js';
import { FinanceContextPanel } from '../components/finance/FinanceContextPanel.js';
import { FINANCE_SAMPLE } from '../components/finance/sample.js';
import { latestFinanceEvidence,type FinancePanelTab } from '../lib/financePresentation.js';

interface FinancePageProps extends Omit<AskFinanceProps, 'workspaceId' | 'workspaceName' | 'revision' | 'dirty'> {
  active: boolean;
}

/** Finance is a conversation workspace; charts and editable plans are supporting evidence. */
export function FinancePage(props: FinancePageProps) {
  const store = useFinanceWorkspace(props.active, props.sessionName);
  const { workspace, dirty, busy } = store;
  const [preview, setPreview] = useState<FinanceImportPreview | null>(null);
  const [importing, setImporting] = useState(false);
  const [month, setMonth] = useState('');
  const [tab, setTab] = useState<FinancePanelTab>('pulse');
  const [workspaceRailOpen, setWorkspaceRailOpen] = useState(false);
  const [contextOpen, setContextOpen] = useState(() => window.matchMedia('(min-width: 1280px)').matches);
  const [followAgent, setFollowAgent] = useState(true);
  const lastEvidence = useRef('');
  const importButton = useRef<HTMLButtonElement>(null);
  const months = useMemo(() => summarizeCash(workspace?.data.records ?? []), [workspace?.data]);
  const selectedMonth = month || months.at(-1)?.month || '';
  const sideBusy = useSideChatBusy();
  const locked = busy || importing || props.processing || sideBusy;
  const evidence = useMemo(() => latestFinanceEvidence(props.messages, workspace?.id, workspace?.revision), [props.messages, workspace?.id, workspace?.revision]);

  useEffect(() => {
    const media = window.matchMedia('(min-width: 1280px)');
    const resize = () => { setContextOpen(media.matches); };
    media.addEventListener('change', resize);
    return () => media.removeEventListener('change', resize);
  }, []);

  useEffect(() => {
    setMonth('');
    setTab('pulse');
    lastEvidence.current = '';
  }, [workspace?.id, workspace?.source]);

  useEffect(() => {
    if (!props.active || !followAgent || !evidence || lastEvidence.current === evidence.key) return;
    lastEvidence.current = evidence.key;
    setTab(evidence.tab);
    if (evidence.month) setMonth(evidence.month);
    // Keep the reply visible on smaller screens; the evidence toggle opens a drawer there.
    if (window.matchMedia('(min-width: 1280px)').matches) setContextOpen(true);
  }, [props.active, followAgent, evidence]);

  const pickImport = async () => {
    if (locked || dirty || preview) return;
    setImporting(true);
    store.setError('');
    try { setPreview(await window.agentApi.pickFinanceImport()); }
    catch (failure) { store.setError((failure as Error).message); }
    finally { setImporting(false); }
  };

  const newChat = async () => {
    if (locked || dirty) return;
    await window.agentApi.newSession('finance');
  };

  const handleApplyProposal = (proposal: FinanceProposal) => {
    if (!workspace) return;
    if (proposal.type === 'add_transaction' && proposal.transaction) {
      const maxRow = workspace.data.records.reduce((max, r) => Math.max(max, r.sourceRow), 1);
      const newRecord = {
        sourceRow: maxRow + 1,
        date: proposal.transaction.date,
        description: proposal.transaction.description,
        category: proposal.transaction.category,
        type: proposal.transaction.type,
        amount: proposal.transaction.amount,
      };
      store.update({
        data: {
          ...workspace.data,
          records: [...workspace.data.records, newRecord],
        },
      });
      setTab('records');
      setContextOpen(true);
    } else if (proposal.type === 'update_budget' && proposal.budget) {
      const existing = workspace.budgets.filter((b) => b.category !== proposal.budget!.category);
      store.update({
        budgets: [...existing, { category: proposal.budget.category, amount: proposal.budget.amount, month: proposal.budget.month || selectedMonth }],
      });
      setTab('budgets');
      setContextOpen(true);
    } else if (proposal.type === 'add_scenario' && proposal.scenario) {
      store.update({
        scenarios: [...workspace.scenarios, proposal.scenario],
      });
      setTab('scenarios');
      setContextOpen(true);
    } else if (proposal.type === 'rename_workspace' && proposal.workspaceName) {
      store.update({
        name: proposal.workspaceName,
      });
      setTab('workspace');
      setContextOpen(true);
    }
  };

  return (
    <main aria-label="Finance workspace" className="flex h-full min-h-0 min-w-0 flex-col text-zinc-100 relative overflow-hidden">
      <FinanceWorkspaceHeader
        active={props.active}
        store={store}
        locked={locked}
        importing={importing}
        importOpen={!!preview}
        importButton={importButton}
        workspaceRailOpen={workspaceRailOpen}
        contextOpen={contextOpen}
        onToggleWorkspaceRail={() => setWorkspaceRailOpen(!workspaceRailOpen)}
        onToggleContext={() => setContextOpen(!contextOpen)}
        onImport={() => void pickImport()}
        onShowWorkspace={() => { setTab('workspace'); setContextOpen(true); }}
      />

      {(store.error || dirty || busy) && <div role={store.error ? 'alert' : 'status'} className={`shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-2 text-xs ${store.error ? 'text-amber-300 bg-amber-400/5' : 'text-zinc-400 bg-white/[0.02]'}`}>
        <span>{store.error || (busy ? 'Loading workspace…' : 'Unsaved changes. Save or discard this draft before switching workspaces, importing, or asking the agent.')}</span>
        {dirty && <button type="button" disabled={locked} onClick={() => void store.discard()} className="text-indigo-300 hover:text-indigo-200 disabled:opacity-50">Discard draft</button>}
      </div>}
      {!dirty && !busy && workspace && <span role="status" className="sr-only">Saved revision {workspace.revision}. Imports, budgets, and scenarios are retained after restarting.</span>}

      <div className="relative flex flex-1 min-h-0 min-w-0">
        {workspaceRailOpen && (
          <FinanceWorkspaceRail
            catalog={store.catalog}
            workspace={workspace}
            dirty={dirty}
            disabled={locked || !!preview}
            onSelect={(id) => {
              void store.select(id);
            }}
            onImport={() => void pickImport()}
            onClose={() => setWorkspaceRailOpen(false)}
            className="flex w-56 shrink-0 flex-col border-r border-white/[0.06] bg-surface-sidebar"
          />
        )}
        <AskFinance
          key={props.sessionName}
          {...props}
          workspaceId={workspace?.id}
          workspaceName={workspace?.name}
          revision={workspace?.revision}
          currency={workspace?.data.currency ?? 'USD'}
          dirty={dirty || !!preview}
          busy={busy || importing || sideBusy}
          messages={props.agentReady ? props.messages : []}
          streamText={props.agentReady ? props.streamText : ''}
          onApplyProposal={handleApplyProposal}
          onExploreSample={() => store.importData(importCashCsv(FINANCE_SAMPLE), 'Sample business · fictional data')}
          onImport={() => void pickImport()}
          onNewChat={newChat}
          onShowEvidence={() => { setTab('workspace'); setContextOpen(true); }}
        />
        <FinanceContextPanel key={workspace?.id ?? workspace?.source ?? 'empty'} workspace={workspace} tab={tab} month={selectedMonth} disabled={locked} dirty={dirty} followAgent={followAgent} sourceRows={evidence?.sourceRows ?? []} onTab={setTab} onMonth={setMonth} onFollowAgent={() => setFollowAgent(!followAgent)} onUpdate={store.update} onClose={() => setContextOpen(false)} onDiscard={() => void store.discard()} className={`${contextOpen ? 'flex' : 'hidden'} absolute inset-y-0 right-0 z-30 w-[min(100%,420px)] shrink-0 flex-col border-l border-white/[0.06] bg-surface-sidebar shadow-2xl xl:static xl:z-auto xl:w-[420px] xl:shadow-none`} />
      </div>

      {preview && (
        <FinanceImportDialog
          preview={preview}
          importButton={importButton}
          onClose={() => setPreview(null)}
          onImport={(data, source) => {
            store.importData(data, source);
            setPreview(null);
            setTab('workspace');
            setContextOpen(true);
          }}
        />
      )}
    </main>
  );
}
